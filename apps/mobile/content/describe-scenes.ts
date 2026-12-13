/**
 * Picture-description scenes. Kept out of curriculum.json on purpose: that file is regenerated.
 * Each scene's photo is `assets/scenes/<id>.jpg`, registered in `scene-images.ts`.
 * The sample and the keywords describe that photo only: objects that are not in the file are not listed.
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
  /** Plain (unpointed) keywords. A hit is a word whose stem matches. Every one is visible in the photo. */
  targetKeywordsHe: string[];
  sampleAnswerHe: string;
  sampleAnswerPlain: string;
  /** Bundled file `assets/scenes/<imageFile>`. Same id as this step, never another scene's photo. */
  imageFile: string;
  /** Photographer and licence, shown on the photo. Proper names, not a translated UI string. */
  credit: string;
};

/** What the checker and the sample answer use: this step's own keywords, reference and photo. */
export function pictureCheck(step: DescribeStep): { keywords: string[]; reference: string; imageFile: string } {
  return { keywords: step.targetKeywordsHe, reference: step.sampleAnswerPlain, imageFile: step.imageFile };
}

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
  credit: string,
): DescribeStep {
  return {
    id,
    themes,
    emoji,
    imageSource: null,
    promptHe: DESCRIBE_PROMPT_HE,
    prompts: PROMPTS,
    targetKeywordsHe,
    sampleAnswerHe,
    sampleAnswerPlain,
    imageFile: `${id}.jpg`,
    credit,
  };
}

export const DESCRIBE_SCENES: DescribeStep[] = [
  // Carmel Market stall: a seller, fruit, red apples. No crowd and no vegetable display.
  scene("shuk", ["food", "shopping", "city"], "🧺", ["שוק", "מוכר", "פירות", "תפוחים", "אדום"],
    "בַּשּׁוּק הַמּוֹכֵר מוֹכֵר פֵּרוֹת. הַתַּפּוּחִים אֲדֻמִּים.",
    "בשוק המוכר מוכר פירות. התפוחים אדומים.",
    "Shlomo Roded · CC BY 2.5"),
  // Sidewalk café: cups of coffee on a table. Nobody is eating cake.
  scene("cafe", ["food", "daily", "people"], "☕", ["קפה", "שולחן"],
    "בְּבֵית קָפֶה יֵשׁ קָפֶה עַל הַשֻּׁלְחָן.",
    "בבית קפה יש קפה על השולחן.",
    "Spielvogel · CC0"),
  // Children swimming in the water. No sand and no sun in the frame.
  scene("beach", ["nature", "weather", "travel"], "🏖️", ["ילדים", "שוחים", "מים"],
    "יְלָדִים שׂוֹחִים בַּמַּיִם.",
    "ילדים שוחים במים.",
    "Kajaanifoto · CC BY-SA 4.0"),
  // A bus stopped at a stop, people waiting. The driver is not visible.
  scene("bus", ["travel", "city"], "🚌", ["אוטובוס", "תחנה", "מחכים", "אנשים"],
    "הָאוֹטוֹבּוּס עוֹמֵד בַּתַּחֲנָה. אֲנָשִׁים מְחַכִּים לָאוֹטוֹבּוּס.",
    "האוטובוס עומד בתחנה. אנשים מחכים לאוטובוס.",
    "John Robert McPherson · CC BY-SA 4.0"),
  // Train at the platform, passengers boarding, suitcases. It is not shown arriving.
  scene("train", ["travel", "city"], "🚆", ["רכבת", "תחנה", "נוסעים", "מזוודות", "עולים"],
    "הָרַכֶּבֶת בַּתַּחֲנָה. הַנּוֹסְעִים עוֹלִים לָרַכֶּבֶת. יֵשׁ מִזְוָדוֹת.",
    "הרכבת בתחנה. הנוסעים עולים לרכבת. יש מזוודות.",
    "Jean-Louis Zimmermann · CC BY 2.0"),
  // Supermarket aisle with a row of carts. No checkout, milk or bread.
  scene("supermarket", ["shopping", "food"], "🛒", ["סופרמרקט", "עגלה"],
    "בַּסּוּפֶּרְמַרְקֶט יֵשׁ עֲגָלוֹת.",
    "בסופרמרקט יש עגלות.",
    "Simmremmai · CC BY-SA 3.0"),
  // A dog on the grass with children. The dog is not running and there are no trees in frame.
  scene("park", ["nature", "animals", "family"], "🌳", ["גינה", "ילדים", "כלב", "עשב"],
    "בַּגִּנָּה יֵשׁ יְלָדִים. כֶּלֶב עַל הָעֵשֶׂב.",
    "בגינה יש ילדים. כלב על העשב.",
    "Shixart1985 · CC BY 2.0"),
  // A Tel Aviv street: buildings, cars, people walking. They are on the crossing, not named as the sidewalk.
  scene("telaviv-street", ["city", "daily"], "🏙️", ["רחוב", "בתים", "מכוניות", "הולכים", "אנשים"],
    "זֶה רְחוֹב בְּתֵל אָבִיב. יֵשׁ בָּתִּים. יֵשׁ מְכוֹנִיּוֹת. אֲנָשִׁים הוֹלְכִים.",
    "זה רחוב בתל אביב. יש בתים. יש מכוניות. אנשים הולכים.",
    "Leon Yaakov · CC BY 2.0"),
  // A family seated at a dinner table. No child drinking water.
  scene("family-dinner", ["family", "home", "food"], "🍽️", ["ארוחה", "אמא", "אבא", "שולחן"],
    "הַמִּשְׁפָּחָה אוֹכֶלֶת אֲרוּחַת עֶרֶב. אִמָּא וְאַבָּא יוֹשְׁבִים לְיַד הַשֻּׁלְחָן.",
    "המשפחה אוכלת ארוחת ערב. אמא ואבא יושבים ליד השולחן.",
    "Unknown · Public domain"),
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
