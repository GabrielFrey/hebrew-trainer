from __future__ import annotations

from biti.config import get_settings

from helpers import login


def test_tutor_item_is_off_by_default(client):
    headers = login(client)
    r = client.post("/tutor/item", headers=headers, json={"prompt": "Write: house", "expected": "בית", "answer": "בירת"})
    assert r.status_code == 404
    assert r.json()["detail"] == "tutor_disabled"


def test_tutor_item_falls_back_to_static_feedback_without_an_llm(client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "tutor_items_enabled", True)
    monkeypatch.setattr(settings, "llm_base_url", "")
    monkeypatch.setattr(settings, "llm_api_key", "")
    headers = login(client)
    r = client.post(
        "/tutor/item",
        headers=headers,
        json={"ui_language": "ru", "prompt": "Write: house", "expected": "בית", "answer": "בירת", "result": "incorrect"},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["source"] == "static"
    assert body["awards_xp"] is False
    assert body["summary"]


def test_tutor_item_requires_a_session(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "tutor_items_enabled", True)
    assert client.post("/tutor/item", json={"prompt": "x"}).status_code in (401, 403)
