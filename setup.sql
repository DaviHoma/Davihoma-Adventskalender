-- =====================================================================
-- DavihomaCoin – Supabase-Einrichtung
-- Einmal komplett im Supabase "SQL Editor" ausführen (Run).
-- Sicherheitsprinzip: Niemand darf Tabellen direkt lesen oder ändern.
-- Alles läuft über die unten definierten Funktionen, die selbst prüfen,
-- wer anfragt. Coins werden nur in der Datenbank gebucht.
-- =====================================================================

-- ---------- Tabellen ----------
create table if not exists public.profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null unique,
  coins integer not null default 0 check (coins >= 0),
  created timestamptz not null default now());
create table if not exists public.admins(
  user_id uuid primary key references auth.users(id) on delete cascade,
  added timestamptz not null default now());
create table if not exists public.config(k text primary key, v text not null);
create table if not exists public.doors(
  day int primary key check (day between 1 and 24),
  value int not null check (value > 0));
create table if not exists public.door_opens(
  user_id uuid not null references auth.users(id) on delete cascade,
  day int not null check (day between 1 and 24),
  at timestamptz not null default now(),
  primary key (user_id, day));
create table if not exists public.codes(
  code text primary key,
  value int not null check (value > 0),
  expires timestamptz,
  max_uses int not null check (max_uses > 0),
  created_by uuid,
  created timestamptz not null default now());
create table if not exists public.redemptions(
  code text not null references public.codes(code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (code, user_id));
create table if not exists public.shop(
  id bigint generated always as identity primary key,
  pos int not null,
  icon text not null,
  name text not null,
  price int not null check (price >= 0));
create table if not exists public.orders(
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item text not null,
  price int not null,
  at timestamptz not null default now(),
  done boolean not null default false);
create table if not exists public.ledger(
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  delta int not null,
  reason text not null,
  at timestamptz not null default now());
create table if not exists public.attempts(
  user_id uuid not null,
  kind text not null,
  at timestamptz not null default now());
create index if not exists attempts_idx on public.attempts(user_id, kind, at);
create table if not exists public.audit(
  id bigint generated always as identity primary key,
  admin_id uuid, action text, detail text,
  at timestamptz not null default now());

-- Zeilen-Sicherheit an, bewusst OHNE Regeln = kein direkter Zugriff für Besucher
alter table public.profiles    enable row level security;
alter table public.admins      enable row level security;
alter table public.config      enable row level security;
alter table public.doors       enable row level security;
alter table public.door_opens  enable row level security;
alter table public.codes       enable row level security;
alter table public.redemptions enable row level security;
alter table public.shop        enable row level security;
alter table public.orders      enable row level security;
alter table public.ledger      enable row level security;
alter table public.attempts    enable row level security;
alter table public.audit       enable row level security;

-- ---------- Startwerte ----------
insert into public.config(k, v) values
  ('currency', 'DHC'),
  ('year', (extract(year from (now() at time zone 'Europe/Berlin')))::int::text),
  ('test', '0'),
  ('next', '0'),
  ('links', '{"discord":"https://discord.com/invite/BjRsU2wzED","twitch":"https://www.twitch.tv/davihoma","instagram":"https://www.instagram.com/ttv_davihoma/","kicktipp":"https://www.kicktipp.de/daviarmy-tippspiel/"}')
on conflict (k) do nothing;
insert into public.shop(pos, icon, name, price)
select * from (values (0,'⭐','Sub (1 Monat)',3000),(1,'🎭','Discord-Rolle',1500),(2,'🎵','Songwunsch',800),
  (3,'🪙','Kanalpunkte (10.000)',500),(4,'👑','VIP (3 Tage)',2500),(5,'🎁','Gutschein (5 €)',4000)) v(pos,icon,name,price)
where not exists (select 1 from public.shop);

-- ---------- Hilfsfunktionen (intern) ----------
create or replace function public.cfg(p_k text) returns text
language sql stable security definer set search_path = '' as $$
  select v from public.config where k = p_k
$$;
create or replace function public.set_cfg(p_k text, p_v text) returns void
language sql security definer set search_path = '' as $$
  insert into public.config(k, v) values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create or replace function public.assert_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from public.admins where user_id = uid) then
    raise exception 'Kein Admin-Zugang.';
  end if;
  return uid;
end $$;
create or replace function public.unlocked_day() returns int
language plpgsql stable security definer set search_path = '' as $$
declare
  b timestamp := now() at time zone 'Europe/Berlin';
  y int := extract(year from b)::int;
  m int := extract(month from b)::int;
  d int := extract(day from b)::int;
  cy int := public.cfg('year')::int;
begin
  if y < cy or (y = cy and m < 12) then return 0; end if;
  if y = cy and m = 12 then return d; end if;
  return 99;
end $$;

-- ---------- Neues Konto: Profil aus dem Twitch-Namen anlegen ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n text;
begin
  n := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'preferred_username',
        new.raw_user_meta_data->>'user_name', new.raw_user_meta_data->>'name',
        new.raw_user_meta_data->>'full_name', 'user'), '[^a-zA-Z0-9_]', '', 'g'));
  if length(n) < 3 then n := 'user_' || substr(new.id::text, 1, 6); end if;
  begin
    insert into public.profiles(id, name) values (new.id, left(n, 25));
  exception when unique_violation then
    insert into public.profiles(id, name) values (new.id, left(n, 19) || '_' || substr(new.id::text, 1, 5));
  end;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Öffentliche Funktionen ----------
create or replace function public.public_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'currency', public.cfg('currency'),
    'image', 'coin.png',
    'links', public.cfg('links')::jsonb,
    'test', public.cfg('test') = '1',
    'next', public.cfg('next')::bigint,
    'year', public.cfg('year')::int,
    'unlocked', public.unlocked_day(),
    'serverTime', (extract(epoch from now()) * 1000)::bigint,
    'shop', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'icon', icon, 'name', name, 'price', price) order by pos)
                      from public.shop), '[]'::jsonb),
    'last', (select jsonb_build_object('user', u.name, 'value', c.value)
             from public.redemptions r
             join public.codes c on c.code = r.code
             join public.profiles u on u.id = r.user_id
             where r.at = (select min(r2.at) from public.redemptions r2 where r2.code = r.code)
             order by r.at desc limit 1))
$$;

create or replace function public.my_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.profiles;
begin
  if uid is null then return jsonb_build_object('me', null::text, 'admin', null::text); end if;
  select * into p from public.profiles where id = uid;
  if not found then return jsonb_build_object('me', null::text, 'admin', null::text); end if;
  return jsonb_build_object(
    'admin', case when exists (select 1 from public.admins where user_id = uid) then p.name else null end,
    'me', jsonb_build_object(
      'name', p.name,
      'coins', p.coins,
      'doors', coalesce((select jsonb_agg(jsonb_build_object('day', o.day, 'value', d.value) order by o.day)
                         from public.door_opens o join public.doors d on d.day = o.day
                         where o.user_id = uid), '[]'::jsonb),
      'history', coalesce((select jsonb_agg(jsonb_build_object('delta', x.delta, 'reason', x.reason,
                            'at', (extract(epoch from x.at) * 1000)::bigint) order by x.id desc)
                           from (select * from public.ledger where user_id = uid order by id desc limit 30) x), '[]'::jsonb)));
end $$;

-- Türchen öffnen
create or replace function public.open_door(p_day int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v int; v_coins int;
begin
  if uid is null then raise exception 'Bitte melde dich an.'; end if;
  if p_day is null or p_day < 1 or p_day > 24 then raise exception 'Türchen ungültig.'; end if;
  if public.cfg('test') <> '1' and p_day > public.unlocked_day() then
    raise exception 'Dieses Türchen ist noch verschlossen 🔒';
  end if;
  insert into public.doors(day, value) values (p_day, 50 + floor(random() * 451)::int) on conflict (day) do nothing;
  select d.value into v from public.doors d where d.day = p_day;
  begin
    insert into public.door_opens(user_id, day) values (uid, p_day);
  exception when unique_violation then
    raise exception 'Dieses Türchen hast du schon geöffnet.';
  end;
  update public.profiles set coins = coins + v where id = uid returning profiles.coins into v_coins;
  insert into public.ledger(user_id, delta, reason) values (uid, v, 'Türchen ' || p_day);
  return jsonb_build_object('value', v, 'coins', v_coins);
end $$;

-- Gutschein einlösen (gibt bei Fehlern ok=false zurück, damit Versuche mitgezählt werden)
create or replace function public.redeem_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  k text := upper(trim(coalesce(p_code, '')));
  c public.codes;
  v_n int;
  v_coins int;
begin
  if uid is null then return jsonb_build_object('ok', false, 'error', 'Bitte melde dich an.'); end if;
  delete from public.attempts where at < now() - interval '1 hour';
  if (select count(*) from public.attempts where user_id = uid and kind = 'redeem' and at > now() - interval '1 minute') >= 12 then
    return jsonb_build_object('ok', false, 'error', 'Zu viele Versuche – bitte kurz warten.');
  end if;
  insert into public.attempts(user_id, kind) values (uid, 'redeem');
  if k !~ '^[A-Z0-9-]{3,32}$' then
    return jsonb_build_object('ok', false, 'error', 'Code unbekannt oder abgelaufen.');
  end if;
  select * into c from public.codes where code = k for update;
  if not found or (c.expires is not null and c.expires < now()) then
    return jsonb_build_object('ok', false, 'error', 'Code unbekannt oder abgelaufen.');
  end if;
  if exists (select 1 from public.redemptions where code = k and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'Du hast diesen Code schon eingelöst.');
  end if;
  select count(*) into v_n from public.redemptions where code = k;
  if v_n >= c.max_uses then
    return jsonb_build_object('ok', false, 'error', 'Zu spät – der Code ist schon vergeben.');
  end if;
  insert into public.redemptions(code, user_id) values (k, uid);
  update public.profiles set coins = coins + c.value where id = uid returning profiles.coins into v_coins;
  insert into public.ledger(user_id, delta, reason) values (uid, c.value, 'Code ' || k);
  return jsonb_build_object('ok', true, 'value', c.value, 'first', (v_n = 0 and c.max_uses = 1), 'coins', v_coins);
end $$;

-- Im Shop kaufen
create or replace function public.buy_item(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.shop; v_coins int;
begin
  if uid is null then raise exception 'Bitte melde dich an.'; end if;
  select * into s from public.shop where id = p_id;
  if not found then raise exception 'Artikel nicht gefunden.'; end if;
  update public.profiles set coins = coins - s.price where id = uid and coins >= s.price returning profiles.coins into v_coins;
  if not found then raise exception 'Nicht genug Coins.'; end if;
  insert into public.orders(user_id, item, price) values (uid, s.name, s.price);
  insert into public.ledger(user_id, delta, reason) values (uid, -s.price, 'Shop: ' || s.name);
  return jsonb_build_object('coins', v_coins);
end $$;

-- ---------- Admin-Funktionen (jede prüft zuerst assert_admin) ----------
create or replace function public.admin_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'doors', coalesce((select jsonb_object_agg(d.day::text, d.value) from public.doors d), '{}'::jsonb),
    'codes', coalesce((select jsonb_agg(x) from (
        select c.code, c.value, (extract(epoch from c.expires) * 1000)::bigint as expires, c.max_uses as max,
               (select count(*) from public.redemptions r where r.code = c.code) as used,
               (select u.name from public.redemptions r join public.profiles u on u.id = r.user_id
                 where r.code = c.code order by r.at limit 1) as "first"
        from public.codes c order by c.created desc limit 100) x), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(x) from (
        select o.id, p.name as "user", o.item, o.price, (extract(epoch from o.at) * 1000)::bigint as at, o.done
        from public.orders o join public.profiles p on p.id = o.user_id order by o.id desc limit 200) x), '[]'::jsonb),
    'users', (select count(*) from public.profiles),
    'top', coalesce((select jsonb_agg(x) from (select name, coins from public.profiles order by coins desc limit 15) x), '[]'::jsonb),
    'cfg', jsonb_build_object('currency', public.cfg('currency'), 'year', public.cfg('year')::int,
                              'test', public.cfg('test') = '1', 'links', public.cfg('links')::jsonb));
end $$;

create or replace function public.admin_create_code(p_code text, p_value int, p_minutes int, p_max int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  aid uuid := public.assert_admin();
  k text := upper(trim(coalesce(p_code, '')));
  v int;
  al text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i int;
begin
  if k = '' then
    k := 'HOHO-';
    for i in 1..6 loop k := k || substr(al, 1 + floor(random() * 32)::int, 1); end loop;
  end if;
  if k !~ '^[A-Z0-9-]{3,32}$' then raise exception 'Code: 3–32 Zeichen (A–Z, 0–9, -).'; end if;
  v := coalesce(p_value, 50 + floor(random() * 451)::int);
  if v < 1 or v > 1000000 then raise exception 'Wert: 1 bis 1.000.000.'; end if;
  if coalesce(p_minutes, 0) < 0 or coalesce(p_minutes, 0) > 525600 then raise exception 'Gültigkeit ungültig.'; end if;
  if coalesce(p_max, 1) < 1 or coalesce(p_max, 1) > 100000 then raise exception 'Max. Einlösungen ungültig.'; end if;
  begin
    insert into public.codes(code, value, expires, max_uses, created_by)
    values (k, v, case when coalesce(p_minutes, 0) > 0 then now() + make_interval(mins => p_minutes) else null end, coalesce(p_max, 1), aid);
  exception when unique_violation then
    raise exception 'Diesen Code gibt es schon.';
  end;
  perform public.set_cfg('next', ((extract(epoch from now()) * 1000)::bigint)::text);
  insert into public.audit(admin_id, action, detail) values (aid, 'code', k || ' ' || v);
  return jsonb_build_object('code', k, 'value', v);
end $$;

create or replace function public.admin_delete_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public.assert_admin();
begin
  delete from public.codes where code = upper(trim(coalesce(p_code, '')));
  insert into public.audit(admin_id, action, detail) values (aid, 'code-löschen', left(coalesce(p_code, ''), 40));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_set_doors(p_values jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public.assert_admin(); d int; x text; v int;
begin
  for d in 1..24 loop
    x := p_values ->> (d::text);
    if exists (select 1 from public.door_opens where day = d) then continue; end if;
    if x is null or x = '' then
      delete from public.doors where day = d;
    else
      v := x::int;
      if v < 1 or v > 1000000 then raise exception 'Türchen %: Wert 1 bis 1.000.000.', d; end if;
      insert into public.doors(day, value) values (d, v) on conflict (day) do update set value = excluded.value;
    end if;
  end loop;
  insert into public.audit(admin_id, action, detail) values (aid, 'türchen', '');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_save_shop(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public.assert_admin(); it jsonb; keep bigint[] := '{}'; idx int := 0; v_id bigint;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 60 then raise exception 'Ungültige Artikelliste.'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if length(trim(coalesce(it ->> 'name', ''))) not between 1 and 60 then raise exception 'Name: 1–60 Zeichen.'; end if;
    if length(trim(coalesce(it ->> 'icon', ''))) not between 1 and 8 then raise exception 'Symbol: 1–8 Zeichen.'; end if;
    if (it ->> 'price')::int < 0 or (it ->> 'price')::int > 10000000 then raise exception 'Preis ungültig.'; end if;
    if (it ->> 'id') is not null then keep := keep || (it ->> 'id')::bigint; end if;
  end loop;
  delete from public.shop where not (id = any (keep));
  for it in select * from jsonb_array_elements(p_items) loop
    v_id := (it ->> 'id')::bigint;
    if v_id is not null and exists (select 1 from public.shop where id = v_id) then
      update public.shop set pos = idx, icon = trim(it ->> 'icon'), name = trim(it ->> 'name'), price = (it ->> 'price')::int where id = v_id;
    else
      insert into public.shop(pos, icon, name, price) values (idx, trim(it ->> 'icon'), trim(it ->> 'name'), (it ->> 'price')::int);
    end if;
    idx := idx + 1;
  end loop;
  insert into public.audit(admin_id, action, detail) values (aid, 'shop', idx || ' Artikel');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_set_config(p_cfg jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public.assert_admin(); l jsonb := '{}'::jsonb; k text; u text; h bigint;
begin
  if (p_cfg -> 'currency') is not null then
    if length(trim(coalesce(p_cfg ->> 'currency', ''))) not between 1 and 20 then raise exception 'Währung: 1–20 Zeichen.'; end if;
    perform public.set_cfg('currency', trim(p_cfg ->> 'currency'));
  end if;
  if (p_cfg -> 'year') is not null then
    if (p_cfg ->> 'year')::int not between 2024 and 2100 then raise exception 'Jahr ungültig.'; end if;
    perform public.set_cfg('year', ((p_cfg ->> 'year')::int)::text);
  end if;
  if (p_cfg -> 'test') is not null then
    perform public.set_cfg('test', case when (p_cfg ->> 'test')::boolean then '1' else '0' end);
  end if;
  if (p_cfg -> 'links') is not null then
    foreach k in array array['discord', 'twitch', 'instagram', 'kicktipp'] loop
      u := coalesce(p_cfg -> 'links' ->> k, '');
      if u <> '' and u !~ '^https://[^[:space:]<>"'']+$' then u := ''; end if;
      l := l || jsonb_build_object(k, u);
    end loop;
    perform public.set_cfg('links', l::text);
  end if;
  if (p_cfg -> 'nextHours') is not null then
    h := (p_cfg ->> 'nextHours')::bigint;
    if h < 0 or h > 720 then raise exception 'Stunden: 0 bis 720.'; end if;
    perform public.set_cfg('next', case when h = 0 then '0' else (((extract(epoch from now()) * 1000)::bigint) + h * 3600000)::text end);
  end if;
  insert into public.audit(admin_id, action, detail) values (aid, 'config', '');
  return public.public_state();
end $$;

create or replace function public.admin_mark_order(p_id bigint, p_done boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public.assert_admin();
begin
  update public.orders set done = coalesce(p_done, false) where id = p_id;
  insert into public.audit(admin_id, action, detail) values (aid, 'bestellung', p_id::text);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_grant(p_name text, p_amount int, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public.assert_admin(); target uuid; why text := left(trim(coalesce(p_reason, '')), 80);
begin
  if p_amount is null or p_amount = 0 or abs(p_amount) > 1000000 then raise exception 'Betrag: ganze Zahl bis 1.000.000, nicht 0.'; end if;
  if why = '' then why := 'Admin-Buchung'; end if;
  select id into target from public.profiles where name = lower(trim(coalesce(p_name, '')));
  if not found then raise exception 'Nutzer nicht gefunden.'; end if;
  update public.profiles set coins = coins + p_amount where id = target and coins + p_amount >= 0;
  if not found then raise exception 'Nicht genug Coins für diese Abbuchung.'; end if;
  insert into public.ledger(user_id, delta, reason) values (target, p_amount, 'Admin: ' || why);
  insert into public.audit(admin_id, action, detail) values (aid, 'coins', lower(trim(p_name)) || ' ' || p_amount);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Rechte: Besucher dürfen NUR die freigegebenen Funktionen aufrufen ----------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant execute on function public.public_state() to anon, authenticated;
grant execute on function public.my_state() to authenticated;
grant execute on function public.open_door(int) to authenticated;
grant execute on function public.redeem_code(text) to authenticated;
grant execute on function public.buy_item(bigint) to authenticated;
grant execute on function public.admin_data() to authenticated;
grant execute on function public.admin_create_code(text, int, int, int) to authenticated;
grant execute on function public.admin_delete_code(text) to authenticated;
grant execute on function public.admin_set_doors(jsonb) to authenticated;
grant execute on function public.admin_save_shop(jsonb) to authenticated;
grant execute on function public.admin_set_config(jsonb) to authenticated;
grant execute on function public.admin_mark_order(bigint, boolean) to authenticated;
grant execute on function public.admin_grant(text, int, text) to authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;
grant usage on schema public to anon, authenticated;
