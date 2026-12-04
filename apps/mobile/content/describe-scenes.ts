/**
 * Picture-description scenes. Kept out of curriculum.json on purpose: that file is regenerated.
 * Photos are not bundled yet: drop `<id>.jpg` into apps/mobile/assets/scenes/ and register it in
 * `scene-images.ts`. Until then the screen draws a tinted placeholder with the scene emoji.
 */

export const DESCRIBE_PROMPT_HE = "תאר את התמונה בעברית:";
export const CHECK_HE = "בדיקה";

export type DescribeStep = {
  id: string;
  /** Curriculum themes (`th`) of the lessons this scene belongs to. */
  themes: string[];
  emoji: string;
  /** Resolved by scene-images.ts; null renders the placeholder. */
  imageSource: number | { uri: string } | null;
  promptHe: string;
  prompts: { ru: string; uk: string; en: string };
  /** Plain (unpointed) keywords. A hit is a word whose stem matches. */
  targetKeywordsHe: string[];
  sampleAnswerHe: string;
  sampleAnswerPlain: string;
};

const PROMPTS = {
  ru: "Опишите картинку на иврите: 2–3 простых предложения.",
  uk: "Опишіть картинку івритом: 2–3 прості речення.",
  en: "Describe the picture in Hebrew: 2–3 simple sentences.",
};

function scene(
  id: string,
  themes: string[],
  emoji: string,
  targetKeywordsHe: string[],
  sampleAnswerHe: string,
  sampleAnswerPlain: string,
): DescribeStep {
  return { id, themes, emoji, imageSource: null, promptHe: DESCRIBE_PROMPT_HE, prompts: PROMPTS, targetKeywordsHe, sampleAnswerHe, sampleAnswerPlain };
}

export const DESCRIBE_SCENES: DescribeStep[] = [
  scene("shuk", ["food", "shopping", "city"], "🧺", ["שוק", "מוכר", "פירות", "ירקות", "אנשים", "תפוחים", "אדום"],
    "בַּשּׁוּק יֵשׁ הַרְבֵּה אֲנָשִׁים. הַמּוֹכֵר מוֹכֵר פֵּרוֹת וִירָקוֹת. הַתַּפּוּחִים אֲדֻמִּים.",
    "בשוק יש הרבה אנשים. המוכר מוכר פירות וירקות. התפוחים אדומים."),
  scene("cafe", ["food", "daily", "people"], "☕", ["קפה", "שותה", "אוכלת", "עוגה", "שולחן", "איש", "אישה"],
    "אֲנִי בְּבֵית קָפֶה. הָאִישׁ שׁוֹתֶה קָפֶה וְהָאִשָּׁה אוֹכֶלֶת עוּגָה. הַשֻּׁלְחָן קָטָן.",
    "אני בבית קפה. האיש שותה קפה והאישה אוכלת עוגה. השולחן קטן."),
  scene("beach", ["nature", "weather", "travel"], "🏖️", ["ים", "חול", "ילדים", "שמש", "שוחים", "כחול"],
    "יֵשׁ יָם כָּחֹל וְחוֹל צָהֹב. יְלָדִים שׂוֹחִים בַּיָּם. הַשֶּׁמֶשׁ חַמָּה.",
    "יש ים כחול וחול צהוב. ילדים שוחים בים. השמש חמה."),
  scene("bus", ["travel", "city"], "🚌", ["אוטובוס", "תחנה", "נהג", "מחכים", "אנשים"],
    "הָאוֹטוֹבּוּס עוֹמֵד בַּתַּחֲנָה. אֲנָשִׁים מְחַכִּים לָאוֹטוֹבּוּס. הַנֶּהָג יוֹשֵׁב.",
    "האוטובוס עומד בתחנה. אנשים מחכים לאוטובוס. הנהג יושב."),
  scene("train", ["travel", "city"], "🚆", ["רכבת", "תחנה", "נוסעים", "מזוודות", "עולים"],
    "הָרַכֶּבֶת מַגִּיעָה לַתַּחֲנָה. הַנּוֹסְעִים עוֹלִים לָרַכֶּבֶת. יֵשׁ מִזְוָדוֹת.",
    "הרכבת מגיעה לתחנה. הנוסעים עולים לרכבת. יש מזוודות."),
  scene("supermarket", ["shopping", "food"], "🛒", ["סופרמרקט", "עגלה", "חלב", "לחם", "קופאי", "קונה"],
    "בַּסּוּפֶּרְמַרְקֶט יֵשׁ עֲגָלוֹת. הָאִשָּׁה קוֹנָה חָלָב וְלֶחֶם. הַקּוּפַּאי עוֹבֵד.",
    "בסופרמרקט יש עגלות. האישה קונה חלב ולחם. הקופאי עובד."),
  scene("park", ["nature", "animals", "family"], "🌳", ["גינה", "עצים", "ילדים", "כלב", "משחקים", "עשב"],
    "בַּגִּנָּה יֵשׁ עֵצִים וִילָדִים. כֶּלֶב רָץ עַל הָעֵשֶׂב. הַיְלָדִים מְשַׂחֲקִים.",
    "בגינה יש עצים וילדים. כלב רץ על העשב. הילדים משחקים."),
  scene("telaviv-street", ["city", "daily"], "🏙️", ["רחוב", "בתים", "מכוניות", "הולכים", "מדרכה"],
    "זֶה רְחוֹב בְּתֵל אָבִיב. יֵשׁ בָּתִּים וּמְכוֹנִיּוֹת. אֲנָשִׁים הוֹלְכִים בַּמִּדְרָכָה.",
    "זה רחוב בתל אביב. יש בתים ומכוניות. אנשים הולכים במדרכה."),
  scene("family-dinner", ["family", "home", "food"], "🍽️", ["משפחה", "ארוחה", "אמא", "אבא", "ילד", "שולחן", "מים"],
    "הַמִּשְׁפָּחָה אוֹכֶלֶת אֲרוּחַת עֶרֶב. אִמָּא וְאַבָּא יוֹשְׁבִים לְיַד הַשֻּׁלְחָן. הַיֶּלֶד שׁוֹתֶה מַיִם.",
    "המשפחה אוכלת ארוחת ערב. אמא ואבא יושבים ליד השולחן. הילד שותה מים."),
];

/** First scene whose themes include `theme`, or null. See sceneForLesson for the fallback. */
export function sceneForTheme(theme: string | null | undefined): DescribeStep | null {
  if (!theme) return null;
  return DESCRIBE_SCENES.find((s) => s.themes.includes(theme)) || null;
}

/**
 * Picture step for any lesson: the scene that matches its theme, otherwise one picked steadily from the
 * slug, so every lesson ends with describing a picture and a replay shows the same scene.
 */
export function sceneForLesson(slug: string, theme: string | null | undefined): DescribeStep | null {
  const themed = sceneForTheme(theme);
  if (themed || !DESCRIBE_SCENES.length) return themed;
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return DESCRIBE_SCENES[h % DESCRIBE_SCENES.length];
}
