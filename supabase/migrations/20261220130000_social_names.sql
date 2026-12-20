-- App Store guideline 1.2: offensive names and nicknames are refused.
--   * name_words(), name_forms(), name_blocked(): new. The app has the same check in apps/mobile/lib/name-filter.ts;
--     packages/grading/test/name-filter.test.ts fails when the two lists drift apart.
--   * profiles_before_write() and handle_available(): same signature, one more check each.
-- Only a name or nickname that changes is checked: profiles saved earlier keep working until they are renamed.

-- The words, already in the form name_forms() produces: lower case, no accents or niqqud, no final Hebrew letters.
--   anywhere: inside any word. starts: at the start of a word. whole: a word or phrase of its own.
-- Words that are also ordinary names or words (Dick, Huy, Niger, the Hebrew word for a cup) are left to reports.
create or replace function public.name_words(p_list text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_list
    when 'anywhere' then array[
      'fuck', 'nigger', 'nigga', 'faggot', 'asshole', 'hitler', 'pizd', 'blyad', 'blyat', 'shlyuh',
      'sharmut', 'kusemek', 'пизд', 'бляд', 'блят', 'шлюх', 'пидор', 'пидар', 'педераст', 'долбоеб',
      'гитлер', 'гітлер', 'наеб', 'заеб', 'выеб', 'уебищ', 'уебок', 'שרמוט', 'כוסאמק', 'היטלר'
    ]
    when 'starts' then array[
      'shit', 'bullshit', 'bitch', 'whore', 'porn', 'rapist', 'motherf', 'dickhead', 'cocksuck',
      'retard', 'pidor', 'pidar', 'mudak', 'nahuy', 'nahui', 'zalup', 'хуи', 'хуе', 'хуя', 'хуев',
      'нахуи', 'похуи', 'охуе', 'ебан', 'еблан', 'ебат', 'ебал', 'ебуч', 'мудак', 'мудил', 'мудоз',
      'гандон', 'залуп', 'говн', 'гівн', 'дебил', 'порно', 'нацист', 'підор', 'підар', 'довбои', 'ібану',
      'ібати', 'курв', 'מזדיינ', 'מניאכ', 'קוקסינל', 'ערבוש'
    ]
    when 'whole' then array[
      'cunt', 'cunts', 'twat', 'fag', 'fags', 'slut', 'sluts', 'nazi', 'nazis', 'wanker', 'pussy',
      'penis', 'vagina', 'chink', 'suka', 'cyka', 'puta', 'puto', 'putas', 'mierda', 'cabron', 'pendejo',
      'merde', 'connard', 'connasse', 'salope', 'pute', 'encule', 'сука', 'суки', 'сучка', 'сучки',
      'бля', 'хуило', 'жопа', 'педик', 'жид', 'жиды', 'хохол', 'хохлы', 'кацап', 'кацапи', 'москаль',
      'москалі', 'чурка', 'чурки', 'хач', 'זונה', 'זונות', 'נאצי', 'נאצימ', 'son of a bitch',
      'kill yourself', 'hijo de puta', 'כוס אמק', 'בנ זונה'
    ]
  end;
$$;

-- The readings of a name: Latin and Cyrillic lookalikes folded to one alphabet, with and without digits read as letters.
-- Words are separated by one space; letters spelled apart ("f u c k") are joined.
create or replace function public.name_forms(p_name text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  with base as (
    select regexp_replace(
      translate(
        regexp_replace(lower(normalize(coalesce(p_name, ''), NFKD)), '[\u0300-\u036f\u0591-\u05c7\u200b-\u200f\u2060\ufeff]', '', 'g'),
        'ךםןףץ', 'כמנפצ'),
      '(.)\1{2,}', '\1', 'g') as s
  ),
  scripts as (
    select translate(s, 'асеорхукмтвні', 'aceopxykmtbhi') as s, '013457@$!' as digits, 'oieastasi' as letters from base
    union all
    select translate(s, 'aceopxykmtbhi', 'асеорхукмтвні'), '013456@', 'оизчзба' from base
  ),
  readings as (
    select s from scripts
    union all
    select translate(s, digits, letters) from scripts
  )
  select array_agg(distinct regexp_replace(
    trim(regexp_replace(s, '[^a-z\u0430-\u044f\u0454\u0456\u0491\u05d0-\u05ea]+', ' ', 'g')),
    '(?<=(^| ).) (?=.( |$))', '', 'g'))
  from readings;
$$;

create or replace function public.name_blocked(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select exists (
    select 1 from unnest(public.name_forms(p_name)) f
    where f ~ ('(' || array_to_string(public.name_words('anywhere'), '|') || ')')
       or f ~ ('(^| )(' || array_to_string(public.name_words('starts'), '|') || ')')
       or f ~ ('(^| )(' || array_to_string(public.name_words('whole'), '|') || ')( |$)')
  );
$$;

-- The profile trigger runs as the person saving, so they need to be able to call these.
revoke all on function public.name_words(text) from public, anon;
revoke all on function public.name_forms(text) from public, anon;
revoke all on function public.name_blocked(text) from public, anon;
grant execute on function public.name_words(text) to authenticated, service_role;
grant execute on function public.name_forms(text) to authenticated, service_role;
grant execute on function public.name_blocked(text) to authenticated, service_role;

create or replace function public.profiles_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.handle_reserved(new.handle::text) and (tg_op = 'INSERT' or new.handle is distinct from old.handle) then
    raise exception 'handle_reserved' using errcode = '23514';
  end if;
  -- 23514 as well, so builds that do not know this message still say "check the fields".
  if (tg_op = 'INSERT' or new.handle::text is distinct from old.handle::text) and public.name_blocked(new.handle::text) then
    raise exception 'name_not_allowed' using errcode = '23514';
  end if;
  if (tg_op = 'INSERT' or new.display_name is distinct from old.display_name) and public.name_blocked(new.display_name) then
    raise exception 'name_not_allowed' using errcode = '23514';
  end if;
  -- An unknown zone raises here instead of breaking the weekly league close later.
  perform now() at time zone new.time_zone;
  new.updated_at := now();
  return new;
end;
$$;

-- Tells whether a nickname can be taken. Reveals nothing but that.
create or replace function public.handle_available(p_handle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_handle ~ '^[A-Za-z0-9_]{3,20}$'
    and not public.handle_reserved(p_handle)
    and not public.name_blocked(p_handle)
    and not exists (
      select 1 from public.profiles p
      where lower(p.handle::text) = lower(p_handle) and p.user_id is distinct from auth.uid()
    );
$$;
