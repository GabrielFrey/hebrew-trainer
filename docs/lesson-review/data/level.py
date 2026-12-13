#!/usr/bin/env python3
"""Этап 2, соответствие уровня: пишет level-NN.md (render.py приклеивает их к партиям) и level-summary.md.
Оценки: level-ratings-{a,b,c,d}.tsv — «урок:цифры», по цифре на слово (1 Алеф … 4 Далет, 5 выше)."""
import json, pathlib, collections, statistics, re
HERE = pathlib.Path(__file__).resolve().parent
C = HERE.parents[2] / 'apps/mobile/content'
load = lambda f: json.load(open(C / f))
NAME = {1: 'Алеф', 2: 'Бет', 3: 'Гимель', 4: 'Далет', 5: 'выше Далета'}
LV = [('beginner', 'a', 'alef', 1), ('elementary', 'b', 'bet', 2), ('intermediate', 'c', 'gimel', 3), ('upper', 'd', 'dalet', 4)]
def sev(target, r):
    if (target <= 2 and r == 5) or r - target >= 3: return 'критично'
    if abs(r - target) >= 2 or r == 5: return 'важно'
    return 'мелко' if r != target else None
def why(w, r):
    out = []
    rank = w.get('freq_rank') or 100000
    out.append('нет в топ-50 000' if rank >= 100000 else f'частотность {rank}')
    if w.get('binyan') in ('pual', 'hufal'): out.append('пассивный биньян')
    if w.get('tense') == 'past' and w['level_t'] == 1: out.append('дано в прошедшем')
    if w.get('tense') == 'future': out.append('дано в будущем')
    if w.get('construction'): out.append('с пометой смихут')
    return ', '.join(out)

sourced = load('sourced-lessons.json')['lessons']
summary, totals, whole = [], collections.Counter(), []
for level, code, slug, t in LV:
    rat = dict(x.split(':') for x in (HERE / f'level-ratings-{code}.tsv').read_text().split())
    lessons = [l for l in sourced if l['level'] == level]
    assert len(rat) == len(lessons)
    c = collections.Counter()
    for n, l in enumerate(lessons, 1):
        d = [int(x) for x in rat[str(n)]]; assert len(d) == len(l['vocabulary'])
        med = statistics.median(d)
        if abs(med - t) >= 2: whole.append((NAME[t], l['slug'], med))
        for w, r in zip(l['vocabulary'], d):
            c[r] += 1; s = sev(t, r)
            if s: totals[(NAME[t], s)] += 1
    n = sum(c.values())
    summary.append(f'| {NAME[t]} | {n} | ' + ' | '.join(f'{c[i]} ({round(100*c[i]/n)}%)' for i in range(1, 6)) + ' |')
    # snippets per batch
    batches = sorted(HERE.parent.glob(f'[0-9][0-9]-sourced-{slug}-*.md'))
    for md in batches:
        a, b = map(int, md.stem.split('-')[-2:])
        if md == batches[-1]: b = len(lessons)
        rows, minor = [], []
        for i in range(a, b + 1):
            l = lessons[i - 1]
            for k, (w, ch) in enumerate(zip(l['vocabulary'], rat[str(i)]), 1):
                r = int(ch); s = sev(t, r)
                if not s: continue
                w = dict(w, level_t=t)
                key = f'{dict(a="A", b="B", c="G", d="D")[code]}{i}.{k}'
                if s == 'мелко': minor.append(f'`{key}` {w["lemma"]} → {NAME[r]}')
                else: rows.append(f'| `{key}` | {w["lemma"]} | {w["en"][:40].replace("|", "/")} | {NAME[r]} | {why(w, r)} | {s} |')
        out = [f'\n## Соответствие уровню (уроки стоят в уровне {NAME[t]})\n']
        if rows: out += ['| ключ | слово | значение | нужен уровень | почему | важность |', '|---|---|---|---|---|---|', *rows]
        if minor: out += [f'\nМелко, соседний уровень ({len(minor)}): ' + '; '.join(minor)]
        (HERE / f'level-{md.name[:2]}.md').write_text('\n'.join(out) + '\n')

# curriculum
cur = load('curriculum.json'); it = cur['items']
flags = json.load(open(HERE / 'level-curriculum.json'))
def table(title, rows, stage_t):
    out = [f'\n## Соответствие уровню: {title}\n', '| урок | id | слово | значение | нужен уровень | важность |', '|---|---|---|---|---|---|']
    c = collections.Counter()
    for slug, i, he, en, ru, r in rows:
        s = sev(stage_t, int(r)) or 'мелко'; c[s] += 1
        out.append(f'| {slug} | `{i}` | {he} | {(en or "")[:40]} | {NAME[int(r)]} | {s} |')
    return out, c
curr = []
for sid, batch, title, t in (('upper', '53', 'раздел «Словарь I» (заявлен A1–A2)', 2), ('advanced', '54', '«Словарь II» (B1, Гимель)', 3), ('fluent', '55', '«Словарь III» (B2, Далет)', 4), ('slang', '52', 'сленг (B1+)', 3)):
    rows, tot = flags[sid]
    out, c = table(title, rows, t)
    if sid == 'slang': out.insert(1, 'Это базовые фразы первого года: в разделе B1+ они слишком просты.\n'); out = [x.replace('| мелко |', '| важно |') for x in out]
    (HERE / f'level-{batch}.md').write_text('\n'.join(out) + '\n')
    curr.append((title, tot, len(rows), c))

(HERE / 'level-57.md').write_text('''
## Соответствие уровню: диалоги

| где | что | нужен уровень | почему | важность |
|---|---|---|---|---|
| `dalet-elementary-dialogues-*`, `dalet-basic-dialogues-*` (Словарь I, A1–A2) | бытовые реплики | соответствует | медиана 5 слов в реплике | — |
| `hey-intermediate-dialogues-1…8` (Словарь II, B1) | бытовые реплики | Бет (A2) | медиана 6 слов, простая грамматика, нет связной речи | важно |
| `vav-advanced-dialogues-1…8`, `vav-expert-dialogues-1…8` (Словарь III, B2) | разговорные реплики | Гимель (B1) | медиана 7 слов; лексика местами B2, но нет аргументации и сложных конструкций | мелко |
''')
(HERE / 'level-02.md').write_text('''
## Соответствие уровню: published

| где | стоит | нужен уровень | почему | важность |
|---|---|---|---|---|
| `gimel-verbs-past-1`, `-2` | в группе «Гимель», помечены beginner / A1 | Алеф–Бет | прошедшее время частых глаголов; название и уровень противоречат друг другу | важно |
| `gimel-verbs-future-1`, `-2`, `gimel-phrases` | «Гимель», elementary / A2 | Бет | будущее время частых глаголов; название не совпадает с уровнем | мелко |
| `gimel-daily-1…3` | «Гимель», A2 | Алеф | כסף, חנות, שעה, שולחן: самая базовая лексика | важно |
| `bet-numbers-1`, `-2` | Бет, A2 | Алеф | числительные; 1–10 уже есть в `vocab-numbers` (Алеф) | важно |
| `bet-family-1`, `-2`, `bet-food-1`, `-2` | Бет, A2 | Алеф | семья и еда первого месяца; семья частично повторяет `vocab-family` | мелко |
| остальные (буквы, приветствия, грамматика, convo) | starter / Алеф | соответствует | | — |
''')
(HERE / 'level-59.md').write_text('''
## Соответствие уровню: глаголы

Поле `level` (elementary → basic → intermediate → advanced) в целом соответствует. Отклонения:

| id | глагол | стоит | нужен | почему | важность |
|---|---|---|---|---|---|
| `verb:met` | למות | intermediate | basic | очень частый глагол | мелко |
| `verb:ganav` | לגנוב | intermediate | basic | частый бытовой глагол | мелко |
| `verb:barakh` | לברוח | intermediate | basic | частый бытовой глагол | мелко |
| `verb:shiker` | לשקר | intermediate | basic | частый бытовой глагол | мелко |
| `verb:hifil-kns` | להכניס | intermediate | basic | частый, пара к להיכנס (elementary) | мелко |
| `verb:שבר-pual` | — | уровень не задан | advanced | пассивный биньян | мелко |
''')

out = ['## Соответствие уровню', '',
 'Оценка одной модели по слову в его задуманном значении (не по частотности омографа). Уроки не переносились, slug не менялись.', '',
 '### Sourced: какого уровня слова стоят в каждом уровне', '',
 '| Стоит в | слов | Алеф | Бет | Гимель | Далет | выше |', '|---|---|---|---|---|---|---|', *summary, '',
 'Несоответствий по важности:', '', '| уровень | критично | важно | мелко |', '|---|---|---|---|']
for t in (1, 2, 3, 4):
    out.append(f'| {NAME[t]} | ' + ' | '.join(str(totals[(NAME[t], s)]) for s in ('критично', 'важно', 'мелко')) + ' |')
out += ['', '### Curriculum', '', '| раздел | слов | не на своём уровне |', '|---|---|---|']
out += [f'| {a} | {b} | {c_} ({round(100*c_/b)}%) |' for a, b, c_, _ in curr]
wc = collections.Counter(x[0] for x in whole)
out += ['', f'Уроки, которые целиком (по медиане) отстоят от своего уровня на два и более: {len(whole)} (' + ', '.join(f'{k} {v}' for k, v in wc.items()) + ').', '',
 '<details><summary>Список этих уроков</summary>', '', ', '.join(f'`{s}`' for _, s, _ in whole), '', '</details>', '',
 '### Порядок и грамматика', '',
 '1. **Алеф стоит вверх ногами** (критично). В уроках 1–150 слов уровня Алеф 62 из 600, в уроках 151–300 их 306 из 600. «Что», «на», «не», «объектный את» идут только с урока 163, а до этого `zod` «замышлять», «блеять», «обрезать».',
 '2. **Бет начинается проще, чем заканчивается Алеф:** в уроках 1–150 Бета 157 слов уровня Алеф.',
 '3. **«Словарь II» (B1) открывается после Далета (B2)** (важно): уровень идёт назад.',
 '4. **«Словарь I» заявлен A1–A2, а 150 из 572 слов гимель и далет** (אלקטרונים, דיוויזיות, מולקולות) (важно).',
 '5. **Грамматика опережает программу:** в Алефе 647 из 1200 карточек даны в прошедшем времени; в Далете 1055 из 1200 в будущем вместо инфинитива; в Бете 250 (важно).',
 '6. **Смихут:** помета стоит у 1135 слов без учёта контекста, в том числе в Алефе и Бете, где тема ещё не введена (важно).',
 '7. **Длина примеров в целом по уровню** (медиана слов: 3, 5, 8, 6). Выбиваются 16 примеров Алефа длиннее 7 слов и 109 примеров Бета длиннее 9 слов (мелко). В Далете пример есть только у 233 из 1200 слов (важно).',
 '8. **Глаголы, published:** названия «Гимель» у уроков уровня Алеф–Бет путают ученика (важно).', '',
 'Если переносить: прогресс привязан к slug и lemma. Перестановка слов между уроками сохранит пройденные slug, но в «пройденном» уроке окажутся другие слова. Это решать отдельно.', '']
(HERE / 'level-summary.md').write_text('\n'.join(out))
print('\n'.join(out[:40])); print(len(whole), totals)
