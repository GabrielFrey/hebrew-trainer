# Manual level picker (proposal only)

There is no manual level control in the build on `biti-ivrit`.

Onboarding's last step offers two actions (`apps/mobile/app/index.tsx` lines 233–258): "Start from Alef" (`go("/learn")`) and "Take a short placement test" (`go("/placement")`). Nothing maps a chosen stage onto the path.

Profile shows the course name and stats (`apps/mobile/app/profile.tsx`). It does not show `user.level`, does not link to placement, and does not reset progress. `t(lang, "profile.level")` exists in the dictionaries and is unused. The path draws each stage's ulpan name (`apps/mobile/components/LearningPath.tsx`); that label is not a button that changes the level.

`user.level` is written only by `applyPlacement` (`apps/mobile/lib/path-core.ts`). The path does not trust that field alone: a stage opens when the previous main stage's gate is in `done`. Setting the label without writing `done` would show a level the learner cannot enter.

## Proposed onboarding

Keep the mascot and the existing sand / olive / indigo palette. On the "Where do you want to start?" step, three choices:

1. Start from Alef. Unchanged. No `done` writes.
2. Take the placement test. Unchanged route.
3. Choose a level. A second step lists only real main stages, with the ulpan name and CEFR already on the catalog:

| Choice | Stage id | What the learner is claiming |
| --- | --- | --- |
| Alef | `starter` | New to the letters |
| Bet | `beginner` | Reads the letters, little vocabulary |
| Gimel | `elementary` | Everyday words and present-tense verbs |
| Dalet | `intermediate` | Past and future, short dialogues |

Do not offer Vocabulary I, slang, idioms, or literary here. Those stages open off a gate or are side sections. A self-picked Dalet is the same ceiling the test already has (`maxLevel: intermediate`).

Choosing Bet, Gimel, or Dalet calls the same `applyPlacement` path as a test result for that stage. Earlier main-stage lessons and gates are marked passed, badges are awarded, and `user.level` updates. The difference from the test is that the learner asserts the stage instead of earning it. Copy has to say that earlier lessons will be marked done and can be replayed, and that those words will not enter review until they are studied or a later change seeds the cards (see the placement audit: `applyPlacement` does not seed `session.srs`).

## Changing it later

Profile, under the course line, gets "Level" with the current ulpan name and a button "Change level". The same four stages. Moving up uses `applyPlacement` again (it only fills stages that are not already passed). Moving down is the dangerous one: deleting `done` entries for the higher stages also deletes real lesson accuracy. The proposal is:

- Moving up: `applyPlacement` only.
- Moving down: ask for confirmation, remove `done` and badges only for stages above the new one, leave `session.srs` cards in place so vocabulary already reviewed is not forgotten. Do not invent a second progress store.

A "Retake placement" link can sit next to it and route to `/placement`. Skip on that screen still must not write a level (current bug).

## Scope

Touched surfaces, when this is built: `apps/mobile/app/index.tsx`, a small picker component, `apps/mobile/app/profile.tsx`, six locale files (`packages/i18n/src/{en,ru,he,uk,es,fr}.ts`), and a test that choosing Gimel marks starter and beginner lessons done and leaves slang locked. No new Hebrew content. No change to `gradePlacement`.

This is a short UI project on top of `applyPlacement`. It is not a new progress model. It should not ship until the placement Hebrew-prompt leak is fixed, or a learner who picks "test" on a Hebrew UI still sees the answers while a learner who picks a level does not.
