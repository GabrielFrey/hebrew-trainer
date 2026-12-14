# Будущие формы в примерах Алефа: список составлен чтением всех примеров, скрипт только считает.
import collections, re, pathlib
F = """תחשוב תפסיק תשכח תתחיל אהיה תלכי יוכל יגיע נהיה תשכחי תסביר יהיה יתורגם אתקשר אחזור אפגוש תגלה תבדוק
תרצה שתרצה תנסה אלך תיקח אוכל תאכל תשחק נוכל תגיד תביא יבוא תוכל ותהנה תפתח תיכנעו ישולם שיחזיר יתרגמו תעבור
תבוא נצטרך תלכי ותשארי שירד אמות תביאי יקבל תזרו כשאגדל שתיקח יתרגם""".split()
# омонимы: считаются только там, где по смыслу будущее
AMB = {"אוכל": ("שלא אוכל",), "נהיה": ("נהיה יחד",), "שירד": ("הלוואי שירד",), "תפתח": ("תפתח את",)}
rows = [l.split("\t") for l in pathlib.Path("out/alef-examples.tsv").read_text().split("\n") if l]
hits = []
for n, slug, word, ex in rows:
    for t in re.findall(r"[א-ת]+", re.sub(r"[֑-ׇ]", "", ex)):
        if t in F and (t not in AMB or any(p in ex for p in AMB[t])):
            hits.append((int(n), slug, word, t, ex)); break
pathlib.Path("out/alef-future.tsv").write_text("".join("\t".join(map(str, h)) + "\n" for h in hits))
print("examples", len(rows), "with future", len(hits), "lessons", len({h[1] for h in hits}))
for h in hits[:8]: print(h[1], h[3], "|", h[4])
