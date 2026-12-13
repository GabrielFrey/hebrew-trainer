# Biti → TestFlight: сборка 38

## Что собирать
| | |
|---|---|
| Репозиторий | `GabrielFrey/hebrew-trainer`, приложение в `apps/mobile` |
| Ветка | `cursor/biti-profile-league` (не `main`) |
| Коммит сборки | `8e4d067` «Keep a chosen level across sync» (после `c46a517` «Build 38»; дальше только эта справка) |
| Версия / сборка | **1.0.0 (38)** |
| Bundle ID | `app.biti.hebrew` |
| App Store Connect ID | `6840442512` (есть в `apps/mobile/eas.json`) |
| Инструменты | Xcode 27.2, Node 22.23.5, Expo SDK 58 |

Если в App Store Connect уже есть сборка 38, поднять номер (проверить там: отсюда не видно).

## Как собрать: архив в Xcode на этом Mac (так делались прошлые сборки)
1. Открыть `apps/mobile/ios/Biti.xcworkspace` (не `.xcodeproj`).
2. Убедиться, что `apps/mobile/.env` смотрит на `https://qkblncdftevuqvdkxkdx.supabase.co`.
3. Устройство «Any iOS Device (arm64)» → Product → Archive.
4. Distribute App → App Store Connect. Это делает владелец проекта.

`aps-environment` в проекте стоит `development`; при экспорте для App Store Xcode подписывает с `production`.

## Если собирать из чистого клона
`apps/mobile/ios` и `.env` в git не входят.

```
npm install
# создать apps/mobile/.env по .env.example (боевой URL и publishable-ключ)
cd apps/mobile && npx expo prebuild --platform ios --no-install
git checkout package.json
cd ios && pod install
```

Команду подписи в Xcode нужно выбрать заново.

## Про EAS (`eas build`) — осторожно
- Профиль `production` имеет `autoIncrement: true`: номер станет **39**, а не 38.
- `.easignore` исключает `.env`, а в `eas.json` переменных нет. Без `EXPO_PUBLIC_SUPABASE_URL` и `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` в окружении EAS приложение соберётся без сервера.

## Сервер (боевой проект `qkblncdftevuqvdkxkdx`)
Все 8 миграций из `supabase/migrations` применены. Функция `push-send` активна, версия 2. Для этой сборки на сервере делать ничего не нужно.

## Изменения после сборки 37
- Вкладка «Лига»: экран, названия лиг, роботы разных цветов.
- Профиль открывается по картинке Бити в шапке.
- Исправления для языков справа налево (капля вкладок, тропа уроков, лента лиги).
- Экран контрольной точки больше не зависает на загрузке.
- Вошедшим пользователям больше не пишут, что у них нет аккаунта.
- Обновлена страница конфиденциальности.
- «Выйти» отключает облачный аккаунт: старый прогресс не возвращается.
- iPhone Duo: панель вкладок справа, экраны не заезжают под камеру и часы.
- Уровень переносится между устройствами; нераспознанное название уровня не сбрасывает его на Пре-Алеф.

## «What to Test» для TestFlight
> New League tab and profile screen. Sign out, then start again: old progress should not come back. Right-to-left (Hebrew) interface. On iPhone Duo the tab bar is on the right, folded and open. After returning from the background, watch for a stutter.

## Проверки
- `typecheck`, `lint`: чисто; `test:offline`: 210 из 210.
- Симулятор iPhone 18 Pro: переключение вкладок 12–16 мс, вылетов нет (`docs/smoothness-plan.md`).
- На настоящем устройстве сборка 38 ещё не проверялась.

## Что не входит
- Из PR #43 (`355b2ed`) взято всё, кроме одного: кнопка «Начать с Алефа» по-прежнему начинает с букв (Пре-Алеф). Решение владельца: иначе новичок пропускал буквы.
- PR #42 и PR #43 открыты и не слиты. Изменения PR #42 в ветке есть.

## Что не в git (намеренно)
`apps/mobile/ios/` (генерируется), `.claude/`, оба `.easignore`, снимки экранов в `artifacts/`. Незакоммиченного кода приложения нет.
