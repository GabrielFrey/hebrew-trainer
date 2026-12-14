# Собирает ../02-report.md из out/*.tsv и написанного вручную текста (report-body.md).
import collections, pathlib, re
here = pathlib.Path(__file__).parent
F = [l.split("\t") for l in (here / "out/findings.tsv").read_text().split("\n")[1:] if l]
fut = [l.split("\t") for l in (here / "out/alef-future.tsv").read_text().split("\n") if l]

def short(slugs):
    """src-beginner-1,2,3 -> src-beginner-1…3"""
    groups, other = collections.defaultdict(set), []
    for s in slugs:
        m = re.match(r"(.*?)-(\d+)$", s)
        groups[m[1]].add(int(m[2])) if m and s.startswith("src-") else other.append(s)
    out = sorted(set(other))
    for p, ns in groups.items():
        ns, runs = sorted(ns), []
        for n in ns:
            if runs and n == runs[-1][1] + 1: runs[-1][1] = n
            else: runs.append([n, n])
        out.append(p + "-" + ", ".join(str(a) if a == b else f"{a}…{b}" for a, b in runs))
    return "; ".join(out)

NAMES = [("word-hard-2", "Слова на два уровня выше и больше"), ("card-future-form", "Форма будущего вместо слова"),
         ("card-inflected", "Форма прошедшего или настоящего вместо слова"), ("card-smichut", "Смихут отдельной карточкой"),
         ("binyan-high", "Нифъаль и выше"), ("word-long", "Слишком длинное слово")]
ap = ["", "## Приложение: id уроков", "", f"**Будущее в примерах Алефа** ({len({h[1] for h in fut})} уроков): {short([h[1] for h in fut])}", ""]
for level, title in [("starter", "Алфавит"), ("beginner", "Алеф"), ("elementary", "Бет"), ("intermediate", "Гимель"), ("upper", "Далет")]:
    for code, name in NAMES:
        slugs = [f[1] for f in F if f[0] == level and f[2] == code]
        if slugs: ap += [f"**{title}. {name}** ({len(set(slugs))} уроков): {short(slugs)}", ""]
ap += ["Полный список по каждой находке (урок, слово) лежит в `data/out/findings.tsv`, экзамены в `data/out/exams.tsv`, примеры с будущим в `data/out/alef-future.tsv`."]
(here.parent / "02-report.md").write_text((here / "report-body.md").read_text() + "\n".join(ap) + "\n")
print((here.parent / "02-report.md").stat().st_size)
