# Считает формы, поданные как самостоятельные слова. Запуск из корня репозитория. Оценка приблизительная.
import json, re, collections
S = json.load(open('apps/mobile/content/sourced-lessons.json'))
pt = lambda s: re.sub('[֑-ׇ]', '', s or '')
VULGAR = {'זונה', 'חרא', 'אנס', 'אונס', 'זנה', 'לעזאזל', 'ממזר', 'זין', 'תחת'}
res = collections.defaultdict(collections.Counter)
for l in S['lessons']:
    for v in l['vocabulary']:
        he, ru, pos = pt(v.get('unpointed') or v['lemma']), v.get('ru') or '', v.get('pos')
        c = res[l['level']]
        c['all'] += 1
        inf = bool(re.search(r'(ть|ться|чь|ти)\b', ru.split(',')[0]))
        if pos == 'verb' and inf and not he.startswith('ל'):
            c['future' if he.startswith(('י', 'ת')) else 'other_form'] += 1
        if pos == 'noun' and he.endswith('ת') and len(he) > 3: c['noun_t'] += 1
        if he in VULGAR: c['vulgar'] += 1
for k, v in res.items(): print(k, dict(v))
