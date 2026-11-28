"""Compose captioned App Store screenshots (iPhone 6.9" 1320x2868, iPad 13" 2064x2752) from raw web-build captures.

Usage: python3 scripts/compose_store_screenshots.py RAW_DIR OUT_DIR [FONT.ttf]. Raw files: {iphone,ipad}-<key>.png (see SET). Needs Pillow.
"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import sys
RAW=sys.argv[1] if len(sys.argv)>1 else 'screenshots/raw'
OUT=sys.argv[2] if len(sys.argv)>2 else 'screenshots'
FONT=sys.argv[3] if len(sys.argv)>3 else '/usr/share/fonts/truetype/sand-box/google/Inter/Inter-VariableFont_opsz,wght.ttf'
SET=[
 ('01-welcome','Learn Modern Hebrew','From the first letter to real life'),
 ('20-path-progress','A clear path to B2','Alphabet, ulpan stages, vocabulary'),
 ('30-words-teach','Meet every word first','Niqqud, transliteration, example'),
 ('30-words-big-grid','Big, clear Hebrew','Quick questions, one at a time'),
 ('40-dialogue-q1','Real everyday dialogues','Pick the reply an Israeli would say'),
 ('40-dialogue-teach','Whole conversations','Every line with transliteration'),
 ('50-practice','Smart reviews','Each word returns before you forget it'),
 ('70-verbs','Verb tables','Seven binyanim with niqqud'),
 ('71-alphabet','Master the alef-bet','Print forms, final letters, examples'),
]
INDIGO=(24,74,130); WHITE=(255,255,255); SOFT=(214,226,240)
def font(size,weight):
    f=ImageFont.truetype(FONT,size)
    try: f.set_variation_by_name(weight)
    except Exception: pass
    return f
def rounded(im,r):
    m=Image.new('L',im.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,im.width-1,im.height-1],r,fill=255)
    out=Image.new('RGBA',im.size); out.paste(im,(0,0),m); return out
def compose(tag,size,top,title_px,sub_px,radius,i,key,title,sub):
    W,H=size
    raw=Image.open(f'{RAW}/{tag}-{key}.png').convert('RGB')
    canvas=Image.new('RGB',size,INDIGO)
    d=ImageDraw.Draw(canvas)
    ft=font(title_px,'Bold'); fs=font(sub_px,'Medium')
    tw=d.textlength(title,font=ft); d.text(((W-tw)/2,top*0.30),title,font=ft,fill=WHITE)
    sw=d.textlength(sub,font=fs); d.text(((W-sw)/2,top*0.30+title_px*1.3),sub,font=fs,fill=SOFT)
    avail_h=H-top-int(H*0.02); avail_w=int(W*0.9)
    s=min(avail_w/raw.width,avail_h/raw.height)
    shot=raw.resize((int(raw.width*s),int(raw.height*s)),Image.LANCZOS)
    shot=rounded(shot,radius)
    x=(W-shot.width)//2; y=top
    shadow=Image.new('RGBA',size,(0,0,0,0)); ImageDraw.Draw(shadow).rounded_rectangle([x,y+16,x+shot.width,y+shot.height+16],radius,fill=(0,0,0,90))
    shadow=shadow.filter(ImageFilter.GaussianBlur(24))
    canvas=Image.alpha_composite(canvas.convert('RGBA'),shadow); canvas.alpha_composite(shot,(x,y))
    name=f"{OUT}/{'iphone-6.9' if tag=='iphone' else 'ipad-13'}-{i:02d}-{key.split('-',1)[1]}.png"
    canvas.convert('RGB').save(name,optimize=True)
    return name
for i,(key,t,s) in enumerate(SET,1):
    print(compose('iphone',(1320,2868),560,92,52,64,i,key,t,s))
    print(compose('ipad',(2064,2752),520,104,58,40,i,key,t,s))
