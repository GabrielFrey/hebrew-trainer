# Biti design rules (mobile)

Palette and mascot are unchanged (`packages/design-tokens`). What changed is how colours are used:

| Colour | Token | Used for |
| --- | --- | --- |
| Indigo | `indigo` | Navigation only: active tab / side-nav item, links, secondary (outlined) buttons, toggles |
| Olive | `olive` | The one primary action on a screen (Check, Next, Continue, Start review), the current path node, correct answers |
| Rust | `pomegranate` / `incorrect` | Errors and destructive actions only (wrong answer, failed save, sign out); hearts |
| Gold | `gold` | Achievements: completed nodes, stage tests, streak |

## Layout
- **Phone:** compact header (Biti, brand, 🔥 streak, ♥ hearts) and a bottom tab bar with five destinations: Learn, Practice (with Review and a due-count badge), Alphabet, Verbs, Profile.
- **iPad / wide web (≥ 768 pt):** side navigation, content centred; lessons and Profile use two panes (question + word list; stats + settings).
- **Lessons and the placement test are focused:** no navigation, only a close button, progress bar, hearts and the reading-aids button (niqqud / transliteration).

## Lesson flow
1. **Teach:** new words one per card (56 pt pointed Hebrew, transliteration, meaning, example), or the whole dialogue / verse set. Skippable.
2. **Practice:** "What does this mean?" shows the word at 56 pt; four short options sit in a 2×2 grid. Recognition options hide transliteration until checked.
3. **Feedback** in a panel under the answer, coloured by result, with the correct answer in Hebrew (32 pt, niqqud per setting).
4. **Finish:** accuracy, XP, streak, daily goal, words added to review; retry offered below 80%.

## Text
- Minimum 13 pt for any label (path node titles included); body 15–16 pt.
- Hebrew inside Latin/Cyrillic text is wrapped in FSI…PDI (`lib/bidi.ts`) so punctuation stays in place.
- Dialogue lines are chat bubbles; speaker 1 and 2 sit on opposite sides.
