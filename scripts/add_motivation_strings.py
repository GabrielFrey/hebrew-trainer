#!/usr/bin/env python3
"""Add the motivation-system strings (streak comeback, freezes, word goals, collection, outfits, reminder note).

  python3 scripts/add_motivation_strings.py

Idempotent. Hebrew wording is short and plain and still belongs on the native-review list.
"""
import json
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "packages" / "i18n" / "src"
OUTFITS = ("cap", "scarf", "glasses", "crown", "medal")

T = {
    "en": dict(
        lesson=dict(freezeEarned="7-day streak! You earned a streak freeze.", comebackPrompt="Your {streak}-day streak broke. Finish one more lesson today to bring it back.", comebackDone="Streak restored: {streak} days!"),
        profile=dict(wordsMemory="Words in memory", nextGoal="Next goal: {count} words", allGoalsDone="All word goals reached", freezes="Streak freezes saved: {n}", collection="Collection", collectionNote="Biti gets a new outfit at every word goal.", outfitOn="Worn", outfitOff="Wear", outfitLocked="At {count} words"),
        reminders=dict(adaptiveNote="Biti picks the hour you usually study."),
        outfit=("Cap", "Scarf", "Glasses", "Crown", "Medal"),
    ),
    "ru": dict(
        lesson=dict(freezeEarned="Серия 7 дней! Вы получили заморозку серии.", comebackPrompt="Серия в {streak} дн. прервалась. Пройдите ещё один урок сегодня, чтобы вернуть её.", comebackDone="Серия восстановлена: {streak} дн.!"),
        profile=dict(wordsMemory="Слов в памяти", nextGoal="Следующая цель: {count} слов", allGoalsDone="Все цели по словам достигнуты", freezes="Заморозок серии в запасе: {n}", collection="Коллекция", collectionNote="За каждую цель по словам Biti получает новый наряд.", outfitOn="Надето", outfitOff="Надеть", outfitLocked="От {count} слов"),
        reminders=dict(adaptiveNote="Biti выбирает час, когда вы обычно занимаетесь."),
        outfit=("Кепка", "Шарф", "Очки", "Корона", "Медаль"),
    ),
    "uk": dict(
        lesson=dict(freezeEarned="Серія 7 днів! Ви отримали заморозку серії.", comebackPrompt="Серія в {streak} дн. перервалась. Пройдіть ще один урок сьогодні, щоб повернути її.", comebackDone="Серію відновлено: {streak} дн.!"),
        profile=dict(wordsMemory="Слів у пам’яті", nextGoal="Наступна мета: {count} слів", allGoalsDone="Усі цілі зі слів досягнуто", freezes="Заморозок серії в запасі: {n}", collection="Колекція", collectionNote="За кожну мету зі слів Biti отримує новий одяг.", outfitOn="Одягнено", outfitOff="Одягнути", outfitLocked="Від {count} слів"),
        reminders=dict(adaptiveNote="Biti обирає годину, коли ви зазвичай навчаєтесь."),
        outfit=("Кепка", "Шарф", "Окуляри", "Корона", "Медаль"),
    ),
    "es": dict(
        lesson=dict(freezeEarned="¡Racha de 7 días! Has ganado una congelación de racha.", comebackPrompt="Tu racha de {streak} días se rompió. Termina una lección más hoy para recuperarla.", comebackDone="¡Racha recuperada: {streak} días!"),
        profile=dict(wordsMemory="Palabras en memoria", nextGoal="Próxima meta: {count} palabras", allGoalsDone="Todas las metas de palabras logradas", freezes="Congelaciones de racha guardadas: {n}", collection="Colección", collectionNote="Biti estrena un atuendo en cada meta de palabras.", outfitOn="Puesto", outfitOff="Ponerse", outfitLocked="Con {count} palabras"),
        reminders=dict(adaptiveNote="Biti elige la hora en que sueles estudiar."),
        outfit=("Gorra", "Bufanda", "Gafas", "Corona", "Medalla"),
    ),
    "fr": dict(
        lesson=dict(freezeEarned="Série de 7 jours ! Vous gagnez un gel de série.", comebackPrompt="Votre série de {streak} jours s’est interrompue. Terminez une leçon de plus aujourd’hui pour la retrouver.", comebackDone="Série retrouvée : {streak} jours !"),
        profile=dict(wordsMemory="Mots en mémoire", nextGoal="Prochain objectif : {count} mots", allGoalsDone="Tous les objectifs de mots sont atteints", freezes="Gels de série en réserve : {n}", collection="Collection", collectionNote="Biti reçoit une nouvelle tenue à chaque objectif de mots.", outfitOn="Porté", outfitOff="Porter", outfitLocked="À {count} mots"),
        reminders=dict(adaptiveNote="Biti choisit l’heure où vous étudiez d’habitude."),
        outfit=("Casquette", "Écharpe", "Lunettes", "Couronne", "Médaille"),
    ),
    "he": dict(
        lesson=dict(freezeEarned="רצף של 7 ימים! קיבלתם הקפאת רצף.", comebackPrompt="הרצף של {streak} ימים נקטע. סיימו עוד שיעור אחד היום כדי להחזיר אותו.", comebackDone="הרצף הוחזר: {streak} ימים!"),
        profile=dict(wordsMemory="מילים בזיכרון", nextGoal="היעד הבא: {count} מילים", allGoalsDone="כל יעדי המילים הושגו", freezes="הקפאות רצף שמורות: {n}", collection="אוסף", collectionNote="ל־Biti יש תלבושת חדשה בכל יעד מילים.", outfitOn="לבוש", outfitOff="ללבוש", outfitLocked="ב־{count} מילים"),
        reminders=dict(adaptiveNote="Biti בוחר את השעה שבה אתם בדרך כלל לומדים."),
        outfit=("כובע", "צעיף", "משקפיים", "כתר", "מדליה"),
    ),
}


def lines_for(d: dict) -> list:
    return [f"    {k}: {json.dumps(v, ensure_ascii=False)}," for k, v in d.items()]


def insert_in_block(lines: list, block: str, new: list) -> None:
    start = next(i for i, ln in enumerate(lines) if ln == f"  {block}: {{")
    end = next(i for i in range(start + 1, len(lines)) if lines[i] == "  },")
    lines[end:end] = new


for lang, data in T.items():
    path = SRC / f"{lang}.ts"
    text = path.read_text(encoding="utf-8")
    if "comebackPrompt" in text:
        print(lang, "already has the keys")
        continue
    lines = text.split("\n")
    for block in ("lesson", "profile", "reminders"):
        insert_in_block(lines, block, lines_for(data[block]))
    at = next(i for i, ln in enumerate(lines) if ln == "  describe: {")
    outfit = "  outfit: { " + ", ".join(f"{k}: {json.dumps(v, ensure_ascii=False)}" for k, v in zip(OUTFITS, data["outfit"])) + " },"
    lines.insert(at, outfit)
    path.write_text("\n".join(lines), encoding="utf-8")
    print(lang, "added")
