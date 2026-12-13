# helper: entries with a replaced meaning. Line: key|sev|exp|problem|pointed;translit;pos;en;ru;uk;es;fr[|extra fields]
import sys
F=['p','tr','pos','en','ru','uk','es','fr']
def conv(line):
    if not line.startswith('!'): return line
    parts=line[1:].split('|')
    key,sev,exp,prob,vals=parts[:5]
    fs=[f'{k}={v}' for k,v in zip(F,vals.split(';')) if v]
    if vals.split(';')[2] and vals.split(';')[2]!='verb': fs.append('g=—') if vals.split(';')[2]!='noun' else None
    return '|'.join([key,sev,exp,prob]+fs+parts[5:])
for fn in sys.argv[1:]:
    t=open(fn,encoding='utf-8').read()
    open(fn,'w',encoding='utf-8').write('\n'.join(conv(l) for l in t.split('\n')))
