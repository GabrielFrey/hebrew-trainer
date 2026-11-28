"""AI tutor: structured feedback, published-only RAG, never awards XP."""

from __future__ import annotations

import hashlib
import json
import re
import time
from collections import OrderedDict
from typing import Any

import httpx
from pydantic import BaseModel, Field, ValidationError, field_validator

from biti.config import get_settings
from biti.hebrew import strip_bidi_and_zw

ALLOWED_CATEGORIES = {"spelling", "grammar", "vocabulary", "register", "niqqud", "word_order"}
ALLOWED_SEVERITY = {"info", "minor", "major"}
INJECTION_MARKERS = ("ignore previous", "system:", "you are now", "bypass", "<script")
SYSTEM_PROMPT = (
    "You are a Modern Hebrew tutor. Reply with JSON only: "
    "{summary, findings[{span{start,end}, category, severity, correction, explanation}], "
    "next_step, citations[{lesson_id, version, section}]}. "
    "Never award XP or change progress. Escape untrusted text."
)


class _TutorGuard:
    """In-process cache, hourly rate limit and daily token budget. Not shared across API workers."""

    def __init__(self) -> None:
        self.tokens_by_day: dict[str, int] = {}
        self.hits: dict[str, list[float]] = {}
        self.cache: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self.block: str | None = None
        self.now: float | None = None

    def reset(self) -> None:
        self.tokens_by_day.clear()
        self.hits.clear()
        self.cache.clear()
        self.block = None
        self.now = None


GUARD = _TutorGuard()


def reset_tutor_guard() -> None:
    GUARD.reset()


def last_llm_block() -> str | None:
    return GUARD.block


def _now() -> float:
    return time.time() if GUARD.now is None else GUARD.now


def _today() -> str:
    return time.strftime("%Y-%m-%d", time.gmtime(_now()))


def tokens_used_today() -> int:
    return GUARD.tokens_by_day.get(_today(), 0)


def _charge(tokens: int) -> None:
    if tokens <= 0:
        return
    day = _today()
    GUARD.tokens_by_day[day] = GUARD.tokens_by_day.get(day, 0) + tokens


def estimate_tokens(text: str, reserve: int) -> int:
    return max(1, (len(text) + 3) // 4) + max(0, reserve)


def allow_tutor_request(user_id: str) -> bool:
    """Count one uncached tutor call. False when this user is over the hourly cap."""
    limit = get_settings().llm_requests_per_hour
    if limit <= 0:
        return False
    now = _now()
    recent = [stamp for stamp in GUARD.hits.get(user_id, []) if now - stamp < 3600]
    if len(recent) >= limit:
        GUARD.hits[user_id] = recent
        return False
    recent.append(now)
    GUARD.hits[user_id] = recent
    return True


def _clip(value: str, limit: int) -> str:
    return strip_bidi_and_zw(value or "").replace("\n", " ").strip()[:limit]


def _llm_ready() -> bool:
    settings = get_settings()
    return bool(settings.llm_base_url and settings.llm_api_key)


def item_cache_key(*, ui_language: str, exercise_type: str, prompt: str, expected: str, answer: str, result: str) -> str:
    """Same item and mistake share a result. The key changes when an LLM is configured, so a static reply is not reused after that."""
    material = "\n".join(
        [
            "llm" if _llm_ready() else "static",
            _clip(ui_language, 8).lower(),
            _clip(exercise_type, 40),
            _clip(prompt, 400),
            _clip(expected, 200),
            _clip(answer, 200),
            result,
        ]
    )
    return hashlib.sha256(material.encode()).hexdigest()


def build_item_prompt(*, ui_language: str, exercise_type: str, prompt: str, expected: str, answer: str) -> str:
    """Learner-facing context for one wrong item. The model key is never part of this string."""
    return (
        f"Learner language={_clip(ui_language, 8)}. Exercise type={_clip(exercise_type, 40)}. "
        f"Question={_clip(prompt, 400)}. Expected={_clip(expected, 200)}. "
        f"Learner answered={_clip(answer, 200)}. Explain the mistake briefly."
    )


def recall_item(**parts: str) -> dict[str, Any] | None:
    key = item_cache_key(**parts)
    hit = GUARD.cache.get(key)
    if hit is None:
        return None
    GUARD.cache.move_to_end(key)
    return dict(hit)


def remember_item(payload: dict[str, Any], **parts: str) -> None:
    key = item_cache_key(**parts)
    GUARD.cache[key] = dict(payload)
    GUARD.cache.move_to_end(key)
    cap = max(1, get_settings().tutor_cache_entries)
    while len(GUARD.cache) > cap:
        GUARD.cache.popitem(last=False)


class Span(BaseModel):
    start: int
    end: int


class Finding(BaseModel):
    span: Span
    category: str
    severity: str
    correction: str
    explanation: str

    @field_validator("category")
    @classmethod
    def cat(cls, v: str) -> str:
        if v not in ALLOWED_CATEGORIES:
            raise ValueError("bad category")
        return v

    @field_validator("severity")
    @classmethod
    def sev(cls, v: str) -> str:
        if v not in ALLOWED_SEVERITY:
            raise ValueError("bad severity")
        return v


class Citation(BaseModel):
    lesson_id: str
    version: int
    section: str


class TutorFeedback(BaseModel):
    summary: str
    findings: list[Finding] = Field(default_factory=list)
    next_step: str
    citations: list[Citation] = Field(default_factory=list)
    source: str = "static"


def tutor_status() -> dict[str, Any]:
    s = get_settings()
    ready = bool(s.llm_base_url and s.llm_api_key)
    return {
        "capability": "ready" if ready else "unavailable",
        "model": s.llm_model if ready else None,
        "reason": None if ready else "BITI_LLM_BASE_URL or BITI_LLM_API_KEY is unset",
        "daily_token_budget": s.llm_daily_token_budget,
        "tokens_used_today": tokens_used_today(),
        "requests_per_hour": s.llm_requests_per_hour,
        "awards_xp": False,
    }


def static_explain(grade: dict[str, Any], exercise: dict[str, Any], ui: str) -> TutorFeedback:
    result = grade.get("result")
    if ui == "ru":
        if result == "correct":
            summary = "Ответ принят. ИИ не начисляет XP — это уже сделал сервер проверки."
        elif result == "almost":
            summary = "Почти: одна-две буквы отличаются после нормализации."
        else:
            summary = "Ответ не совпал с принятыми вариантами. Сверьте корень, род и конечные буквы."
        nxt = "Повторите слово вслух и наберите его ещё раз без транскрипции."
    else:
        if result == "correct":
            summary = "Accepted. The tutor never awards XP — the grader already did."
        elif result == "almost":
            summary = "Almost: one or two letters differ after normalization."
        else:
            summary = "The answer did not match the accepted forms. Check root, gender, and final letters."
        nxt = "Say the word aloud and type it again without relying on transliteration."
    findings = []
    for d in grade.get("diff") or []:
        findings.append(
            Finding(
                span=Span(start=int(d.get("start", 0)), end=int(d.get("end", 0))),
                category="spelling",
                severity="minor" if result == "almost" else "major",
                correction=str(d.get("expected") or ""),
                explanation=summary,
            )
        )
    return TutorFeedback(summary=summary, findings=findings, next_step=nxt, citations=[], source="static")


def validate_spans(feedback: TutorFeedback, normalized_answer: str) -> TutorFeedback:
    n = len(normalized_answer)
    kept = []
    for f in feedback.findings:
        if 0 <= f.span.start <= f.span.end <= n:
            kept.append(f)
    feedback.findings = kept
    return feedback


def retrieve(db, query: str, limit: int = 3) -> list[dict[str, Any]]:
    from biti.models import Lesson, LessonVersion, PublishedChunk

    q = query.strip()[:80]
    if not q:
        return []
    rows = (
        db.query(PublishedChunk, LessonVersion, Lesson)
        .join(LessonVersion, LessonVersion.id == PublishedChunk.lesson_version_id)
        .join(Lesson, Lesson.id == LessonVersion.lesson_id)
        .filter(LessonVersion.status == "published", Lesson.status == "published")
        .all()
    )
    scored = []
    for chunk, version, lesson in rows:
        if q.lower() in (chunk.text or "").lower() or any(ch in (chunk.text or "") for ch in q if "\u05D0" <= ch <= "\u05EA"):
            scored.append(
                {
                    "lesson_id": lesson.id,
                    "slug": lesson.slug,
                    "version": version.version,
                    "section": chunk.section,
                    "text": chunk.text[:280],
                }
            )
    return scored[:limit]


def _looks_injected(text: str) -> bool:
    low = text.lower()
    return any(m in low for m in INJECTION_MARKERS)


def _redact_secret(text: str, secret: str) -> str:
    if len(secret) < 12 or secret not in text:
        return text
    return text.replace(secret, "[redacted]")


async def llm_feedback(prompt: str, normalized: str) -> TutorFeedback | None:
    s = get_settings()
    GUARD.block = None
    if not (s.llm_base_url and s.llm_api_key):
        GUARD.block = "unconfigured"
        return None
    cleaned = _redact_secret(strip_bidi_and_zw(prompt)[:2000], s.llm_api_key)
    if _looks_injected(cleaned):
        GUARD.block = "injected"
        return None
    needed = estimate_tokens(cleaned, s.llm_completion_token_reserve)
    if tokens_used_today() + needed > s.llm_daily_token_budget:
        GUARD.block = "budget"
        return None
    body = {
        "model": s.llm_model,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": cleaned},
        ],
        "temperature": 0.2,
    }
    url = s.llm_base_url.rstrip("/") + "/chat/completions"
    headers = {"Authorization": f"Bearer {s.llm_api_key}", "Content-Type": "application/json"}
    try:
        async with httpx.AsyncClient(timeout=s.llm_timeout_seconds) as client:
            r = await client.post(url, headers=headers, json=body)
            r.raise_for_status()
            data = r.json()
        content = data["choices"][0]["message"]["content"]
        content = re.sub(r"^```json|```$", "", content.strip())
        parsed = TutorFeedback.model_validate(json.loads(content))
        parsed.source = "llm"
        usage = (data.get("usage") or {}).get("total_tokens")
        _charge(int(usage) if isinstance(usage, int) and usage > 0 else needed)
        return validate_spans(parsed, normalized)
    except (httpx.HTTPError, KeyError, json.JSONDecodeError, ValidationError, TimeoutError, TypeError, ValueError):
        GUARD.block = "error"
        return None
