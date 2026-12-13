#!/usr/bin/env python3
"""Собирает docs/lesson-review/NN-*.md из data/NN-*.txt. Контент не меняет.
Строка находки: ключ|важность(K/V/M, ? = проверить человеком)|эксперты(1-4)|проблема|поле=стало|...
Ключи: A1.1 (sourced: уровень, урок, строка); slug, slug#лемма, slug/id (published);
id единицы curriculum; verb:id; letter:id; *имя = системная находка."""
import json, pathlib, sys, collections
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
C = ROOT / 'apps/mobile/content'
load = lambda f: json.load(open(C / f))
idx = {}
LV = {'beginner': 'A', 'elementary': 'B', 'intermediate': 'G', 'upper': 'D'}
for l in load('sourced-lessons.json')['lessons']:
    n = l['slug'].rsplit('-', 1)[1]
    for i, v in enumerate(l['vocabulary'], 1):
        idx[f"{LV[l['level']]}{n}.{i}"] = v
p = load('published.json')
for l in p['lessons']:
    idx[l['slug']] = l
    for v in l['vocabulary']: idx[f"{l['slug']}#{v['lemma']}"] = v
    for e in l['exercises']: idx[f"{l['slug']}/{e['id']}"] = e
for i in p['placement']['items']: idx[f"placement/{i['id']}"] = i
cur = load('curriculum.json')['items']
idx.update(dict(cur.items() if isinstance(cur, dict) else cur))
for v in load('verbs.json')['paradigms']: idx[f"verb:{v.get('id') or v['root']+'-'+v['binyan']}"] = v
al = load('alphabet.json')
for v in al.get('letters', []): idx[f"letter:{v.get('id')}"] = v
SEV = {'K': 'критично', 'V': 'важно', 'M': 'мелко'}
EXP = {'1': 'носитель', '2': 'преподаватель', '3': 'филолог', '4': 'сленг'}
CODES = {
    'H': 'Огласовка, транслитерация и разбор взяты от другого слова с тем же написанием (омоним); переводы нужно привести к значению примера',
    'P': 'Неверная часть речи (и биньян): в примере это не глагол',
    'T': 'Перевод не того значения, что в примере',
    'F': 'Огласована не та форма, что в примере',
    'R': 'Неверная огласовка или транслитерация',
    'E': 'Перевод примера не соответствует ивриту',
    'X': 'Пример не подходит к слову (там другое слово)',
    'L': 'Неестественный или неверный перевод',
}
ALIAS = {'p': 'pointed', 'tr': 'translit', 'g': 'gender', 'bin': 'binyan', 'xhe': 'example_he',
         'xen': 'example_en', 'xru': 'example_ru', 'xuk': 'example_uk', 'xes': 'example_es', 'xfr': 'example_fr'}

def get(rec, key, field):
    if key[0] in 'ABGD' and key[1:2].isdigit(): field = ALIAS.get(field, field)
    elif field == 'p' and 'p' not in rec: field = 'pointed'
    elif field == 'tr' and 'tr' not in rec: field = 'translit'
    cur = rec
    for part in field.split('.'):
        if isinstance(cur, list): cur = cur[int(part)] if part.isdigit() and int(part) < len(cur) else None
        elif isinstance(cur, dict): cur = cur.get(part)
        else: return field, None
    return field, cur

def label(rec, key):
    if rec is None: return ''
    for f in ('lemma', 'he', 'infinitive'):
        if isinstance(rec.get(f), str): return rec[f]
    for f in ('prompt', 'title'):
        if isinstance(rec.get(f), dict): return rec[f].get('ru', '')
    return ''

def cell(x):
    if x is None: return '—'
    if not isinstance(x, str): x = json.dumps(x, ensure_ascii=False)
    return x.replace('|', '\\|')

def parse(path):
    for n, line in enumerate(path.read_text().splitlines(), 1):
        if not line.strip() or line.startswith('#'): continue
        parts = line.split('|')
        if len(parts) < 4: sys.exit(f'{path.name}:{n}: мало полей')
        key, sev, exp, prob = parts[:4]
        if key not in idx and not key.startswith('*'): sys.exit(f'{path.name}:{n}: нет ключа {key}')
        if sev[0] not in SEV: sys.exit(f'{path.name}:{n}: важность {sev}')
        fields = [x.split('=', 1) for x in parts[4:] if '=' in x]
        code, _, extra = prob.partition(' ')
        if code and all(c in CODES for c in code.split('+')):
            prob = '. '.join(CODES[c] for c in code.split('+')) + (('. ' + extra) if extra else '')
        new = dict(fields)
        rec = idx.get(key)
        if rec and key[0] in 'ABGD' and new.get('pos') not in (None, 'verb'):
            for f in ('binyan', 'tense'):
                if rec.get(f) and f not in new: fields.append([f, '—'])
        yield key, sev, exp, prob, fields

def main():
    total = collections.Counter()
    for src in sorted(HERE.glob('[0-9]*.txt')):
        rows = list(parse(src))
        head = [l[2:] for l in src.read_text().splitlines() if l.startswith('# ')]
        c = collections.Counter(r[1][0] for r in rows)
        human = sum('?' in r[1] for r in rows)
        total.update(c); total['?'] += human
        title = head[0] if head else src.stem
        out = [f'# {title}', ''] + head[1:] + ['', f"Находок: {len(rows)} (критично {c['K']}, важно {c['V']}, мелко {c['M']}; проверить человеком {human}).", '']
        for key, sev, exp, prob, fields in rows:
            rec = idx.get(key)
            mark = ' · **проверить человеком**' if '?' in sev else ''
            who = ', '.join(EXP[e] for e in exp if e in EXP)
            out += [f"### `{key}` {label(rec, key)} · {SEV[sev[0]]}{mark}", f'{prob} _({who})_', '']
            if fields:
                out += ['| поле | сейчас | исправить на |', '|---|---|---|']
                for f, new in fields:
                    name, old = get(rec, key, f) if rec is not None else (f, None)
                    out.append(f'| {name} | {cell(old)} | {cell(new)} |')
                out.append('')
        extra = HERE / f'level-{src.name[:2]}.md'
        if extra.exists(): out.append(extra.read_text())
        (HERE.parent / f'{src.stem}.md').write_text('\n'.join(out))
        print(f"{src.stem}: {len(rows)}", end='; ')
    print('\nИтого', dict(total))

main()
