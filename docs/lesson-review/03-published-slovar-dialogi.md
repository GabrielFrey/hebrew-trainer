# Партия 03. Published: тематический словарь, диалоги, проверки, placement

Охват: vocab-*, convo-*, boss-*, checkpoint-*, placement.

Находок: 34 (критично 3, важно 12, мелко 19; проверить человеком 10).

### `vocab-numbers` Числа 1–10 · важно
Урок называется «Числа 1–10», но чисел 6–9 в нём нет _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| vocabulary | [{"lemma": "אחת", "pointed": "אַחַת", "unpointed": "אחת", "translit": "akhát", "ru": "одна", "en": "one (f)", "gender": null, "number": "sg", "root": null, "binyan": null, "audio": null, "uk": "одна", "es": "una", "fr": "une", "l10n_status": {"en": "approved", "ru": "approved", "he": "approved", "uk": "in_review", "es": "in_review", "fr": "in_review"}}, {"lemma": "שתיים", "pointed": "שְׁתַּיִם", "unpointed": "שתיים", "translit": "shtáyim", "ru": "две", "en": "two (f)", "gender": null, "number": "sg", "root": null, "binyan": null, "audio": null, "uk": "дві", "es": "dos", "fr": "deux", "l10n_status": {"en": "approved", "ru": "approved", "he": "approved", "uk": "in_review", "es": "in_review", "fr": "in_review"}}, {"lemma": "שלוש", "pointed": "שָׁלוֹשׁ", "unpointed": "שלוש", "translit": "shalósh", "ru": "три (ж.)", "en": "three (f)", "gender": null, "number": "sg", "root": null, "binyan": null, "audio": null, "uk": "три", "es": "tres", "fr": "trois", "l10n_status": {"en": "approved", "ru": "approved", "he": "approved", "uk": "in_review", "es": "in_review", "fr": "in_review"}}, {"lemma": "ארבע", "pointed": "אַרְבַּע", "unpointed": "ארבע", "translit": "arbá", "ru": "четыре (ж.)", "en": "four (f)", "gender": null, "number": "sg", "root": null, "binyan": null, "audio": null, "uk": "чотири", "es": "cuatro", "fr": "quatre", "l10n_status": {"en": "approved", "ru": "approved", "he": "approved", "uk": "in_review", "es": "in_review", "fr": "in_review"}}, {"lemma": "חמש", "pointed": "חָמֵשׁ", "unpointed": "חמש", "translit": "khamésh", "ru": "пять (ж.)", "en": "five (f)", "gender": null, "number": "sg", "root": null, "binyan": null, "audio": null, "uk": "п’ять", "es": "cinco", "fr": "cinq", "l10n_status": {"en": "approved", "ru": "approved", "he": "approved", "uk": "in_review", "es": "in_review", "fr": "in_review"}}, {"lemma": "עשר", "pointed": "עֶשֶׂר", "unpointed": "עשר", "translit": "éser", "ru": "десять (ж.)", "en": "ten (f)", "gender": null, "number": "sg", "root": null, "binyan": null, "audio": null, "uk": "десять", "es": "diez", "fr": "dix", "l10n_status": {"en": "approved", "ru": "approved", "he": "approved", "uk": "in_review", "es": "in_review", "fr": "in_review"}}] | добавить שש, שבע, שמונה, תשע (добавление, прежние слова не трогать) |

### `vocab-numbers` Числа 1–10 · мелко
ru помечает женский род только с «три», uk/es/fr не помечают вовсе (en помечает везде). Единообразно: «(ж.)» / «(жін.)» / «(f.)» у 3–10 _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| objective.ru | Использовать набор «Числа 1–10». | Выучить числа 1–10 (женский род, так считают в быту) |

### `vocab-shuk` На рынке · мелко
en: «Use the at the shuk set.» — неграмматично _(филолог)_

| поле | сейчас | исправить на |
|---|---|---|
| objective.en | Use the at the shuk set. | Learn the “At the shuk” words. |

### `vocab-home` Дом · мелко
en: «Use the at home set.» — неграмматично _(филолог)_

| поле | сейчас | исправить на |
|---|---|---|
| objective.en | Use the at home set. | Learn the “At home” words. |

### `vocab-home` Дом · мелко
ru: заголовок «Дом» вместо «Дома» _(филолог)_

| поле | сейчас | исправить на |
|---|---|---|
| title.ru | Дом | Дома |

### `vocab-greetings/mc-1` Как будет «привет / мир»? · важно
en: «What is X?» — калька, читается как «что такое X». Системно во всех mc-1…5 тематических уроков _(филолог)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.en | What is hello / peace? | How do you say “hello / peace” in Hebrew? |

### `vocab-shuk/mc-4` Как будет «сколько это стоит»? · мелко
es и fr: двойные вопросительные знаки без кавычек _(филолог)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.es | ¿Cómo se dice ¿cuánto cuesta? en hebreo? | ¿Cómo se dice «¿cuánto cuesta?» en hebreo? |
| prompt.fr | Comment dit-on combien ça coûte ? en hébreu ? | Comment dit-on « combien ça coûte ? » en hébreu ? |
| prompt.en | What is how much is it? | How do you say “how much is it?” in Hebrew? |

### `convo-emergency#אבדתי` אבדתי · критично
אָבַדְתִּי читается авáдти (шва нах), а не avadeti. Кроме того, «я заблудился» живой иврит говорит הָלַכְתִּי לְאִבּוּד или אֲנִי אָבוּד / אֲבוּדָה; אבדתי звучит как «я пропал / погиб». Лемму без решения не меняю _(носитель, филолог)_

| поле | сейчас | исправить на |
|---|---|---|
| translit | avadeti | avadti |
| note | — | решить: заменить на הלכתי לאיבוד (меняет lemma → перенос карточек) |

### `convo-emergency#צריך עזרה` צריך עזרה · мелко
Естественнее с подлежащим: אֲנִי צָרִיךְ עֶזְרָה (без него тоже говорят) _(носитель)_

### `convo-introductions#שלום, מה שמך` שלום, מה שמך · мелко · **проверить человеком**
מַה שִּׁמְךָ формально; в живой речи «אֵיךְ קוֹרְאִים לְךָ?», что согласуется с ответом «קוראים לי» из того же урока _(носитель, филолог)_

### `convo-introductions#אני מרוסיה` אני מרוסיה · мелко · **проверить человеком**
Единственный вариант «я из России» неуместен для многих учеников (в т.ч. с украинским интерфейсом). Решить: нейтральный пример или добавить вариант «מֵאוּקְרָאִינָה» _(филолог)_

### `convo-phone#הלו` הלו · мелко · **проверить человеком**
Словарная огласовка — הַלּוֹ _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| pointed | הָלוֹ | הַלּוֹ |

### `convo-introductions/key-phrase` Наберите ключевую фразу · важно · **проверить человеком**
«Наберите ключевую фразу» — не сказано какую, из пяти фраз урока. Проверить, что видно на экране _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.ru | Наберите ключевую фразу | Наберите по-ивритски: привет, как тебя зовут (м.) |
| prompt.uk | Наберіть ключову фразу | Наберіть івритом: привіт, як тебе звати (чол.) |
| prompt.en | Type the key phrase | Type in Hebrew: hello, what is your name (m) |
| prompt.es | Escribe la frase clave | Escribe en hebreo: hola, ¿cómo te llamas? (m.) |
| prompt.fr | Tapez la phrase clé | Tapez en hébreu : bonjour, comment t’appelles-tu ? (m.) |

### `convo-shuk/key-phrase` Наберите ключевую фразу · важно · **проверить человеком**
То же _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.ru | Наберите ключевую фразу | Наберите по-ивритски: сколько это стоит |
| prompt.uk | Наберіть ключову фразу | Наберіть івритом: скільки це коштує |
| prompt.en | Type the key phrase | Type in Hebrew: how much is it |
| prompt.es | Escribe la frase clave | Escribe en hebreo: ¿cuánto cuesta? |
| prompt.fr | Tapez la phrase clé | Tapez en hébreu : combien ça coûte ? |

### `convo-transport/key-phrase` Наберите ключевую фразу · важно · **проверить человеком**
То же; к тому же принимается «איפה האוטובוס», которого в уроке нет _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.ru | Наберите ключевую фразу | Наберите по-ивритски: где остановка |
| prompt.uk | Наберіть ключову фразу | Наберіть івритом: де зупинка |
| prompt.en | Type the key phrase | Type in Hebrew: where is the stop |
| prompt.es | Escribe la frase clave | Escribe en hebreo: ¿dónde está la parada? |
| prompt.fr | Tapez la phrase clé | Tapez en hébreu : où est l’arrêt ? |

### `convo-cafe/key-phrase` Наберите ключевую фразу · важно · **проверить человеком**
То же _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.ru | Наберите ключевую фразу | Наберите по-ивритски: можно кофе |
| prompt.uk | Наберіть ключову фразу | Наберіть івритом: можна каву |
| prompt.en | Type the key phrase | Type in Hebrew: can I have a coffee |
| prompt.es | Escribe la frase clave | Escribe en hebreo: ¿me pones un café? |
| prompt.fr | Tapez la phrase clé | Tapez en hébreu : je peux prendre un café ? |

### `convo-phone/key-phrase` Наберите ключевую фразу · важно · **проверить человеком**
То же _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.ru | Наберите ключевую фразу | Наберите по-ивритски: алло |
| prompt.uk | Наберіть ключову фразу | Наберіть івритом: алло |
| prompt.en | Type the key phrase | Type in Hebrew: hello (on the phone) |
| prompt.es | Escribe la frase clave | Escribe en hebreo: ¿aló? |
| prompt.fr | Tapez la phrase clé | Tapez en hébreu : allô |

### `convo-emergency/key-phrase` Наберите ключевую фразу · важно · **проверить человеком**
То же _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.ru | Наберите ключевую фразу | Наберите по-ивритски: нужна помощь (м.) |
| prompt.uk | Наберіть ключову фразу | Наберіть івритом: мені потрібна допомога (чол.) |
| prompt.en | Type the key phrase | Type in Hebrew: I need help (m) |
| prompt.es | Escribe la frase clave | Escribe en hebreo: necesito ayuda (m.) |
| prompt.fr | Tapez la phrase clé | Tapez en hébreu : j’ai besoin d’aide (m.) |

### `convo-transport/order` Соберите приветствие · мелко
«Соберите приветствие» из одной плитки שלום в диалоге о транспорте — пустое задание (плеер пропускает). То же в cafe, phone, emergency, shuk, introductions _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| tokens | ["שלום"] | ["איפה","התחנה","בבקשה"] |
| accepted | ["שלום"] | ["איפה","התחנה","בבקשה"] |

### `*convo-distractor`  · важно
Системная: в каждом вопросе «Значение …» convo-уроков второй вариант — всегда «до свидания», первый всегда правильный. Дать отвлекающие из слов того же урока и перемешивать _(преподаватель)_

### `*tts-note`  · важно
Системная: в объяснении всех convo-уроков «Аудирование необязательно без TTS» (на всех языках) — служебная и устаревшая фраза, озвучка в приложении есть. Убрать второе предложение _(филолог)_

### `placement/p14` Наберите на иврите: я писал · мелко
ru «я писал» → естественнее «я написал» (כתבתי); uk так же _(филолог)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.ru | Наберите на иврите: я писал | Наберите на иврите: я написал |
| prompt.uk | Наберіть івритом: я писав | Наберіть івритом: я написав |

### `placement/p8` Наберите: комната · мелко
Ивритский текст с английским словом _(носитель)_

| поле | сейчас | исправить на |
|---|---|---|
| prompt.he | הקלידו: room | הקלידו: חדר |

### `bet-food-1#תפוח` תפוח · критично
Транслитерация неверна: под ח гласная «пату́ах гнува» — тапу́ах, не tapukha _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| translit | tapukha | tapúakh |

### `gimel-daily-3#מפתח` מפתח · критично
То же: מַפְתֵּחַ — мафтэ́ах, не maftekha _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| translit | maftekha | maftéakh |

### `gimel-daily-3#חלון` חלון · мелко
Двойное l в транслитерации лишнее _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| translit | khallon | khalon |

### `bet-numbers-1#שתיים` שתיים · важно
שְׁתַּיִם читается shtáyim, а не shetayim _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| translit | shetayim | shtáyim |

### `bet-numbers-2#שתים עשרה` שתים עשרה · важно
שְׁתֵּים читается shteym, а не shetem _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| translit | shetem esre | shteym esre |

### `bet-numbers-2#שלושים` שלושים · мелко
Живое чтение — shloshim _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| translit | sheloshim | shloshim |

### `gimel-verbs-past-2#ידעתי` ידעתי · мелко
es «supe» = «узнал»; «я знал» — «sabía» _(филолог)_

| поле | сейчас | исправить на |
|---|---|---|
| es | supe | sabía |

### `gimel-verbs-past-2#רציתי` רציתי · мелко
es: для состояния естественнее «quería» _(филолог)_

| поле | сейчас | исправить на |
|---|---|---|
| es | quise | quería |

### `checkpoint-elementary` Проверка: Бет · мелко
В ru нет второй фразы, которая есть в uk/es/fr _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| explanation.ru | 80% открывают гимель. | 80% открывают гимель. Можно сдать досрочно. |

### `checkpoint-intermediate` Проверка: Гимель · мелко
То же _(преподаватель)_

| поле | сейчас | исправить на |
|---|---|---|
| explanation.ru | 80% открывают далет. | 80% открывают далет. Можно сдать досрочно. |

### `gimel-verbs-past-1` Прошедшее время · 1 · мелко · **проверить человеком**
Уровень в данных не совпадает с названием: уроки «gimel-*» помечены beginner/elementary. Проверить порядок в программе _(преподаватель)_
