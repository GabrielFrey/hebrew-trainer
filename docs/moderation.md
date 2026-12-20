# Жалобы и имена игроков

App Store (Guideline 1.2) ждёт, что на жалобы реагируют быстро: ориентир — в течение суток.
Жалобы видны только владельцу проекта: Supabase → SQL Editor. Из приложения таблица `reports` не читается.

## Посмотреть новые жалобы

```sql
select r.id, r.created_at, r.reason, r.target_handle, r.target_name,
       p.handle as handle_now, p.display_name as name_now,
       count(*) over (partition by r.target) as open_reports_on_player
from public.reports r
left join public.profiles p on p.user_id = r.target
where r.status = 'new'
order by open_reports_on_player desc, r.created_at;
```

Причины: `name` — имя или ник, `abuse` — оскорбления, `cheating` — нечестный XP, `other` — другое.
`target_handle` и `target_name` — то, что видел автор жалобы: игрок мог потом переименоваться.

## Принять меры

Подставьте ник вместо `НИК`.

```sql
-- Убрать имя (останется ник).
update public.profiles set display_name = '' where lower(handle::text) = lower('НИК');

-- Заменить ник на нейтральный.
update public.profiles set handle = 'learner_' || floor(random() * 1e9)::bigint where lower(handle::text) = lower('НИК');
```

Удаление аккаунта (Authentication → Users → Delete user) необратимо: вместе с ним удаляются прогресс игрока и жалобы на него.

## Закрыть жалобу

```sql
update public.reports set status = 'resolved', resolved_at = now() where id = 123;   -- меры приняты
update public.reports set status = 'dismissed', resolved_at = now() where id = 123;  -- нарушения нет
```

Пока жалоба открыта, повторная от того же человека по той же причине не создаётся. Лимит — 20 жалоб в сутки с аккаунта.

## Список запрещённых слов

Список хранится в двух местах и должен совпадать (это проверяет `packages/grading/test/name-filter.test.ts`):

- база: функция `name_words()`, файл `supabase/migrations/20261220130000_social_names.sql`;
- приложение: `apps/mobile/lib/name-filter.ts`.

После применения миграции новые слова добавляются новой миграцией, которая заменяет `name_words()`; тест нужно направить на неё.
Имена проверяются только при изменении: старые профили фильтр не трогает. Слова, которые бывают обычными именами
(Dick, Huy), в список не входят: для них есть жалобы.

## Подозрительный XP (журнал `xp_anomalies`)

Сервер режет XP, который не похож на реальные занятия, и записывает каждый случай: сколько телефон заявил (`claimed`), сколько засчитано (`given`) и почему (`reason`):
- `lesson_cap` — за урок больше 400 XP;
- `lessons_per_day` — больше 40 уроков за день;
- `too_fast` — урок меньше чем через 30 секунд после другого (по часам телефона);
- `reviews_per_day` — больше 300 XP за повторения в день;
- `future` — время на телефоне впереди серверного больше чем на 5 минут.

Кто чаще всего попадает в журнал за неделю:

```sql
select p.handle, a.reason, count(*) as times, sum(a.claimed - a.given) as cut
from public.xp_anomalies a
left join public.profiles p on p.user_id = a.user_id
where a.created_at > now() - interval '7 days'
group by p.handle, a.reason
order by cut desc
limit 50;
```

Журнал ничего не меняет сам: отрезанный XP уже не засчитан. Повод для действий (сброс лиги, удаление аккаунта) — только повторяющиеся случаи вместе с жалобами.
