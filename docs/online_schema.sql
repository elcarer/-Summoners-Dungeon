-- «Развернутый Мир»: серверная часть онлайн-режима (W446–W450), проект
-- Supabase The Unfolded World. Файл применяется ЦЕЛИКОМ, повтор безопасен:
--   node for_work/online_apply.mjs   (токен — в переменной окружения SBT)
-- Устройство и протокол — docs/online.md.
--
-- Таблицы лежат в закрытой схеме online: PostgREST её не отдаёт, прав у anon
-- нет. Клиент ходит только в функции public.sd_* (security definer). Игрок
-- входит по имени и паролю (W450), дальше устройство узнают по случайному ключу:
-- сервер хранит лишь sha256 ключа и bcrypt пароля.
-- Аккаунт: players — имя, пароль, рейтинг, счёт боёв; devices — где выполнен
-- вход; cards и heroes — добытая коллекция; decks — колоды; matches — бои. Учёт
-- добычи для владельца проекта — отчёты gain_check и gain_log.

create schema if not exists online;
revoke all on schema online from public, anon, authenticated;

-- ── Таблицы ────────────────────────────────────────────────────────────────
create table if not exists online.players (
    id         uuid primary key default gen_random_uuid(),
    name       text not null,
    pass       text,                      -- bcrypt пароля; null — ещё не придуман (игра до W450)
    tag        int not null,              -- номер к имени: его показывает игра до W450
    rating     int not null default 1000,
    wins       int not null default 0,
    losses     int not null default 0,
    topic      uuid not null default gen_random_uuid(), -- личный канал realtime
    starter    text not null default '',  -- метка выданного стартового набора
    created_at timestamptz not null default now(),
    seen_at    timestamptz not null default now()
);
create unique index if not exists players_nick on online.players (lower(name), tag);
-- по имени входят: у аккаунтов с паролем оно единственное
create unique index if not exists players_login on online.players (lower(name)) where pass is not null;
create index if not exists players_rating on online.players (rating desc);
create index if not exists players_seen on online.players (seen_at);

-- устройства, на которых выполнен вход (W450). Ключ каждое придумывает само
create table if not exists online.devices (
    id         int generated always as identity primary key,
    key_hash   bytea not null unique,
    player     uuid not null references online.players (id) on delete cascade,
    gains      int not null default 0,    -- номер последней принятой с него посылки добытого
    created_at timestamptz not null default now(),
    seen_at    timestamptz not null default now()
);
create index if not exists devices_player on online.devices (player);

-- коллекция аккаунта (W448): стартовый набор и всё, что добыто в обычной игре.
-- Строка — ОДНА копия карты (их не больше трёх) со своим временем (W449). Отсюда
-- ничего не уходит: проданное, потерянное и «Новая игра» коллекцию не уменьшают
create table if not exists online.cards (
    player   uuid not null references online.players (id) on delete cascade,
    card     text not null,
    copy     smallint not null check (copy between 1 and 3), -- которая по счёту
    device   int,                                -- с какого устройства (devices.id)
    batch    int not null,                       -- номер его посылки; 0 — стартовый набор
    got_at   timestamptz not null,               -- когда добыта: со слов игры
    added_at timestamptz not null default now(), -- когда записана: часы сервера
    primary key (player, card, copy)
);
create table if not exists online.heroes (
    player   uuid not null references online.players (id) on delete cascade,
    hero     text not null,
    device   int,
    batch    int not null,
    got_at   timestamptz not null,
    added_at timestamptz not null default now(),
    primary key (player, hero)
);

-- колоды игрока; id даёт клиент — повтор отправки не создаст вторую
create table if not exists online.decks (
    id         uuid primary key,
    player     uuid not null references online.players (id) on delete cascade,
    name       text not null default '',
    hero       text not null,
    cards      jsonb not null,
    created_at timestamptz not null default now(),
    saved_at   timestamptz not null default now()
);
create index if not exists decks_player on online.decks (player, created_at);

-- отметки регистраций (предел новых профилей с одного адреса за час);
-- адрес не хранится — только соль+sha256, строки живут сутки
create table if not exists online.signups (
    ip bytea not null,
    at timestamptz not null default now()
);
create index if not exists signups_ip on online.signups (ip, at);

-- промахи пароля (предел его подбора), строки живут сутки
create table if not exists online.tries (
    player uuid not null references online.players (id) on delete cascade,
    ip     bytea,
    at     timestamptz not null default now()
);
create index if not exists tries_player on online.tries (player, at);
create index if not exists tries_ip on online.tries (ip, at);

create table if not exists online.conf (
    k text primary key,
    v text not null
);
insert into online.conf (k, v) values ('salt', gen_random_uuid()::text)
    on conflict (k) do nothing;

-- очередь подбора: одна строка на игрока
create table if not exists online.queue (
    player uuid primary key references online.players (id) on delete cascade,
    ver    text not null,
    deck   jsonb not null,
    rating int not null,
    since  timestamptz not null default now(),
    polled timestamptz not null default now()
);

-- комнаты «Игра с другом»
create table if not exists online.rooms (
    code   text primary key,
    host   uuid not null unique references online.players (id) on delete cascade,
    ver    text not null,
    deck   jsonb not null,
    since  timestamptz not null default now(),
    polled timestamptz not null default now()
);

-- матч: p1 ходит первым. Бой считают оба клиента из одного зерна, сервер
-- ведёт только журнал действий и итог
create table if not exists online.matches (
    id       uuid primary key default gen_random_uuid(),
    topic    uuid not null default gen_random_uuid(),
    ver      text not null,
    mode     text not null,                 -- ranked | friend
    seed     bigint not null,
    p1       uuid not null references online.players (id) on delete cascade,
    p2       uuid not null references online.players (id) on delete cascade,
    i1       jsonb not null,                -- {n, t, r, h, c}: имя, номер, рейтинг, герой, карты
    i2       jsonb not null,
    seq      int not null default 0,        -- номер последней записи журнала
    actor    smallint not null default 1,   -- от кого ждём действия
    state    text not null default 'play',  -- play | done
    winner   smallint,                      -- 1 | 2 | 0 (ничья, спор)
    reason   text,                          -- base | concede | left | timeout | dispute | gone
    delta    int not null default 0,        -- изменение рейтинга p1 (у p2 — обратное)
    rep1     smallint,
    rep2     smallint,
    rep_at   timestamptz,
    desync   int not null default 0,        -- сколько раз бой сводили снимком
    re1      boolean not null default false, -- просьбы о реванше
    re2      boolean not null default false,
    next     uuid,                          -- матч-реванш
    em1      timestamptz,
    em2      timestamptz,
    dev1     int,                           -- устройство, открывшее бой последним (devices.id):
    dev2     int,                           -- играет оно, прежнее уходит в лобби
    seen1    timestamptz not null default now(),
    seen2    timestamptz not null default now(),
    last_at  timestamptz not null default now(), -- последняя запись журнала
    turn_at  timestamptz not null default now(), -- начало текущего хода
    created_at timestamptz not null default now(),
    ended_at timestamptz
);
create index if not exists matches_p1 on online.matches (p1, state, created_at desc);
create index if not exists matches_p2 on online.matches (p2, state, created_at desc);
create index if not exists matches_end on online.matches (ended_at);

-- журнал боя: только дописывается; n — свой счётчик места (повтор отправки
-- после обрыва связи не создаёт вторую запись)
create table if not exists online.match_log (
    match uuid not null references online.matches (id) on delete cascade,
    seq   int not null,
    seat  smallint not null,
    n     int not null,
    kind  text not null,
    data  jsonb not null,
    at    timestamptz not null default now(),
    primary key (match, seq),
    unique (match, seat, n)
);

-- ── Учёт добычи: поиск жуликов (W449) ──────────────────────────────────────
-- Отчёты для владельца проекта, игре не видны: панель Supabase → Table Editor →
-- схема online. Как читать — docs/online.md, «Кто накрутил карты».
drop view if exists online.gain_check, online.gain_log;

-- каждая копия карты и каждый герой: когда записаны и когда добыты
create view online.gain_log with (security_invoker = on) as
    select date_trunc('second', x.added_at) as записано, date_trunc('second', x.got_at) as добыто,
        p.name as игрок, x.what as что, x.id, x.copy as копия, x.device as устройство, x.batch as посылка,
        x.player as player_id
    from (select player, 'карта' as what, card as id, copy, device, batch, got_at, added_at from online.cards
        union all
        select player, 'герой', hero, null, device, batch, got_at, added_at from online.heroes) x
    join online.players p on p.id = x.player
    order by x.added_at desc, x.got_at desc, x.id, x.copy;

-- по строке на игрока, подозрительные сверху. Порог «за час» — прикидка: бои и
-- сундуки дают карт 10–30, а сотня — это 17 бустеров подряд, 51 ресурс
create view online.gain_check with (security_invoker = on) as
with r as (
    select player, device, batch, batch = 0 as start, got_at, added_at from online.cards
    union all
    select player, device, batch, batch = 0, got_at, added_at from online.heroes
), w as (
    -- got_n, added_n — сколько набралось за час, начиная с этой карты; prev —
    -- самая поздняя добыча из прежних посылок того же устройства: в новой всё
    -- обязано быть позже
    select r.*,
        count(*) over (partition by player, start order by got_at
            range between current row and interval '1 hour' following) as got_n,
        count(*) over (partition by player, start order by added_at
            range between current row and interval '1 hour' following) as added_n,
        max(got_at) over (partition by player, device, start order by batch
            range between unbounded preceding and 1 preceding) as prev
    from r
), s as (
    select player,
        count(*) filter (where not start) as game,
        max(got_n) filter (where not start) as got_hour,
        (array_agg(got_at order by got_n desc, got_at) filter (where not start))[1] as got_from,
        max(added_n) filter (where not start) as added_hour,
        (array_agg(added_at order by added_n desc, added_at) filter (where not start))[1] as added_from,
        count(*) filter (where not start and got_at < prev - interval '10 minutes') as odd,
        max(added_n) filter (where start) as start
    from w group by player
), y as (
    -- стартовый набор присылает игра, своего у сервера нет: в нём не больше 222
    -- карт и героев (18 колод по 12 и 6 героев)
    select s.*, case when got_hour > 100 then got_hour end as fast, nullif(odd, 0) as forged,
        case when start > 300 then start end as fat
    from s
)
select row_number() over (order by greatest(y.fast, y.forged, y.fat) desc nulls last,
        y.got_hour desc nulls last, p.created_at) as место,
    p.name as игрок,
    nullif(concat_ws('; ', 'добыто за час: ' || y.fast, 'время добычи не сходится: ' || y.forged,
        'стартовый набор: ' || y.fat || ' (обычно около 220)'), '') as подозрение,
    coalesce(y.got_hour, 0) as добыто_за_час, date_trunc('second', y.got_from) as час_добычи,
    coalesce(y.added_hour, 0) as записано_за_час, date_trunc('second', y.added_from) as час_записи,
    coalesce(y.game, 0) as добыто_всего, coalesce(y.start, 0) as стартовых,
    date_trunc('second', p.created_at) as аккаунт_создан, p.id as player_id
from online.players p left join y on y.player = p.id
order by 1;

alter table online.players   enable row level security;
alter table online.devices   enable row level security;
alter table online.tries     enable row level security;
alter table online.cards     enable row level security;
alter table online.heroes    enable row level security;
alter table online.decks     enable row level security;
alter table online.signups   enable row level security;
alter table online.conf      enable row level security;
alter table online.queue     enable row level security;
alter table online.rooms     enable row level security;
alter table online.matches   enable row level security;
alter table online.match_log enable row level security;
revoke all on all tables in schema online from public, anon, authenticated;

-- ── Внутренние помощники ───────────────────────────────────────────────────
create or replace function online.key_hash(p_key text) returns bytea
language sql immutable set search_path = '' as $$
    select case when length(p_key) between 32 and 200 then sha256(convert_to(p_key, 'UTF8')) end
$$;

create or replace function online.device(p_key text) returns int
language sql stable security definer set search_path = '' as $$
    select id from online.devices where key_hash = online.key_hash(p_key)
$$;

-- игрок этого устройства
create or replace function online.who(p_key text) returns online.players
language plpgsql security definer set search_path = '' as $$
declare r online.players; d online.devices;
begin
    select * into d from online.devices where key_hash = online.key_hash(p_key);
    select * into r from online.players where id = d.player;
    if d.seen_at < now() - interval '20 seconds' then update online.devices set seen_at = now() where id = d.id; end if;
    if r.seen_at < now() - interval '20 seconds' then update online.players set seen_at = now() where id = r.id; end if;
    return r;
end $$;

-- адрес игрока (соль+sha256). cf-connecting-ip ставит сама сеть, подделать его
-- нельзя; x-forwarded-for — можно
create or replace function online.ip() returns bytea
language sql stable security definer set search_path = '' as $$
    select sha256(convert_to((select v from online.conf where k = 'salt')
        || coalesce(h ->> 'cf-connecting-ip', h ->> 'x-forwarded-for'), 'UTF8'))
    from (select nullif(current_setting('request.headers', true), '')::json as h) x
$$;

-- отпечаток пароля: p_salt — новая соль или прежний отпечаток (для сверки).
-- sha256 до bcrypt — чтобы длинный пароль не обрезался на 72 байтах
create or replace function online.pass_hash(p_pass text, p_salt text) returns text
language sql set search_path = '' as $$
    select extensions.crypt(encode(sha256(convert_to(normalize(p_pass), 'UTF8')), 'base64'), p_salt)
$$;
create or replace function online.pass_new(p_pass text) returns text
language sql set search_path = '' as $$
    select case when p_pass is not null then online.pass_hash(p_pass, extensions.gen_salt('bf', 10)) end
$$;

-- верен ли пароль игрока: null — да, иначе код ошибки. За 15 минут — не больше
-- 10 промахов с адреса по игроку, 30 с адреса и 50 по игроку со всех адресов
create or replace function online.pass_why(p online.players, p_pass text) returns text
language plpgsql security definer set search_path = '' as $$
declare a bytea := online.ip();
begin
    perform pg_advisory_xact_lock(450001, hashtext(p.id::text)); -- залпом предел не проскочить
    if (select count(*) filter (where player = p.id and ip = a) >= 10 or count(*) filter (where ip = a) >= 30
            or count(*) filter (where player = p.id) >= 50
        from online.tries where (player = p.id or ip = a) and at > now() - interval '15 minutes') then
        return 'tries'; end if;
    if online.pass_hash(p_pass, p.pass) = p.pass then
        delete from online.tries where player = p.id and ip = a;
        return null;
    end if;
    insert into online.tries (player, ip) values (p.id, a);
    return 'pass';
end $$;

-- завести игрока и впустить устройство; p_pass null — игра до W450: имена там
-- повторяются, игроков различает номер. Ответ — код ошибки или null
create or replace function online.enroll(p_key text, p_name text, p_pass text) returns text
language plpgsql security definer set search_path = '' as $$
declare a bytea := online.ip(); p uuid;
begin
    if (select count(*) from online.signups where ip = a and at > now() - interval '1 hour') >= 20 then
        return 'limit'; end if;
    for i in 1..8 loop
        begin
            insert into online.players (name, tag, pass)
                values (p_name, 1000 + floor(random() * 9000)::int, online.pass_new(p_pass)) returning id into p;
            insert into online.devices (key_hash, player) values (online.key_hash(p_key), p);
            if a is not null then insert into online.signups (ip) values (a); end if;
            return null;
        exception when unique_violation then
            if (online.who(p_key)).id is not null then return null; end if; -- тот же запрос пришёл дважды
            exit when p_pass is not null;
        end;
    end loop;
    return case when p_pass is null then 'name' else 'taken' end;
end $$;

-- игрок забыл пароль: новый задаёт владелец проекта — панель, SQL Editor:
--   select online.reset_pass('Имя', 'новый пароль');
create or replace function online.reset_pass(p_name text, p_pass text) returns text
language plpgsql security definer set search_path = '' as $$
declare p uuid;
begin
    if char_length(p_pass) not between 6 and 64 then return 'Пароль — от 6 до 64 знаков'; end if;
    update online.players set pass = online.pass_new(p_pass)
        where lower(name) = lower(btrim(p_name)) and pass is not null returning id into p;
    if p is null then return 'Игрока с таким именем и паролем нет'; end if;
    delete from online.devices where player = p;
    delete from online.tries where player = p;
    return 'Пароль сменён, вход на всех устройствах завершён';
end $$;

-- бой этого места открыт на другом устройстве?
create or replace function online.elsewhere(m online.matches, seat int, p_key text) returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce(case when seat = 1 then m.dev1 else m.dev2 end <> online.device(p_key), false)
$$;

-- имя: 2–16 знаков, без служебных и невидимых символов. По нему входят и узнают
-- друг друга, поэтому одинаковое на вид должно быть одинаковым (NFKC)
create or replace function online.clean_name(p_name text) returns text
language sql immutable set search_path = '' as $$
    select case when char_length(s) between 2 and 16 then s end from (
        select btrim(regexp_replace(regexp_replace(normalize(coalesce(p_name, ''), NFKC),
            '[[:cntrl:]<>&"''`\\#@/\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]', '', 'g'), '\s+', ' ', 'g')) as s) q
$$;

-- форма колоды {h, c}; предел длины — только от мусора, правилом он не
-- является. Стихии карт проверяют оба клиента по каталогу своей версии
-- (версии у матча одинаковые)
create or replace function online.deck_ok(d jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare bad int;
begin
    if d is null or jsonb_typeof(d) <> 'object' or jsonb_typeof(d -> 'c') is distinct from 'array'
        or length(d::text) > 30000 then return false; end if;
    if coalesce(d ->> 'h', '') !~ '^[A-Za-z][A-Za-z0-9]{0,31}$' then return false; end if;
    select count(*) into bad from jsonb_array_elements(d -> 'c') x
        where jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ '^[A-Za-z][A-Za-z0-9]{0,15}$';
    return bad = 0;
end $$;

-- годится ли колода игрока для боя: null — да; deck — кривая, size — меньше
-- p_min карт, own — героя или столько копий нет в аккаунте
create or replace function online.deck_why(p uuid, d jsonb, p_min int) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
    if not online.deck_ok(d) then return 'deck'; end if;
    if jsonb_array_length(d -> 'c') < p_min then return 'size'; end if;
    if not exists (select 1 from online.heroes where player = p and hero = d ->> 'h')
        or exists (select 1 from (select x, count(*) as k
                from jsonb_array_elements_text(d -> 'c') x group by x) q
            where q.k > (select count(*) from online.cards where player = p and card = q.x))
        then return 'own'; end if;
    return null;
end $$;

-- когда добыта i-я копия. p_times {id: [время копии, мс…]} и p_clock («сейчас») —
-- по часам игрока: важна только разница, сбитые часы не мешают. Времени нет, оно
-- кривое или «из будущего» — значит, сейчас
create or replace function online.got_at(p_times jsonb, p_clock bigint, id text, i int) returns timestamptz
language sql stable set search_path = '' as $$
    select now() - make_interval(secs => least(1e9, greatest(0, coalesce(
        (p_clock - case when t ~ '^[0-9]{1,15}$' then t::bigint end) / 1000.0, 0)))::float8)
    from (select p_times -> id ->> (i - 1) as t) x
$$;

-- зачислить карты {id: копий} и героев [id…], каждую копию — со временем.
-- Посылка 0 — стартовый набор: он не прибавляется, а дополняет то, что есть
create or replace function online.credit(p uuid, p_device int, p_batch int, p_cards jsonb, p_heroes jsonb,
    p_times jsonb default null, p_clock bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if jsonb_typeof(p_cards) = 'object' then
        insert into online.cards (player, card, copy, device, batch, got_at)
            select p, e.key, h.n + i, p_device, p_batch, online.got_at(p_times, p_clock, e.key, i)
            from jsonb_each_text(p_cards) e
                cross join lateral (select case when p_batch = 0 then 0 else count(*) end as n
                    from online.cards where player = p and card = e.key) h
                cross join generate_series(1, 3) i
            where e.key ~ '^[A-Za-z][A-Za-z0-9]{0,15}$' and h.n + i <= 3
                and i <= case when e.value ~ '^[1-9][0-9]{0,2}$' then e.value::int else 0 end
            on conflict do nothing;
    end if;
    if jsonb_typeof(p_heroes) = 'array' then
        insert into online.heroes (player, hero, device, batch, got_at)
            select distinct p, x, p_device, p_batch, online.got_at(p_times, p_clock, x, 1)
            from jsonb_array_elements_text(p_heroes) x
                where x ~ '^[A-Za-z][A-Za-z0-9]{0,31}$'
            on conflict do nothing;
    end if;
    -- каталога карт у сервера нет (он меняется каждую волну) — предел от мусора
    if (select count(*) from online.cards where player = p) > 4000
        or (select count(*) from online.heroes where player = p) > 1000 then
        raise exception 'collection'; end if;
end $$;

-- визитка игрока в матче
create or replace function online.card_of(p online.players, d jsonb) returns jsonb
language sql immutable set search_path = '' as $$
    select jsonb_build_object('n', p.name, 't', p.tag, 'r', p.rating,
        'h', d ->> 'h', 'c', d -> 'c')
$$;

create or replace function online.send(p_topic uuid, p_event text, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform realtime.send(p_data, p_event, p_topic::text, false);
exception when others then null; -- realtime лежит — клиенты доберут опросом
end $$;

create or replace function online.active_match(p uuid) returns uuid
language sql stable security definer set search_path = '' as $$
    select id from online.matches
        where state = 'play' and (p1 = p or p2 = p)
        order by created_at desc limit 1
$$;

create or replace function online.new_match(p_mode text, p_ver text,
    a uuid, da jsonb, b uuid, db jsonb, a_first boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pa online.players; pb online.players; mid uuid;
begin
    select * into pa from online.players where id = case when a_first then a else b end;
    select * into pb from online.players where id = case when a_first then b else a end;
    insert into online.matches (ver, mode, seed, p1, p2, i1, i2)
        values (p_ver, p_mode, floor(random() * 4294967295)::bigint, pa.id, pb.id,
            online.card_of(pa, case when a_first then da else db end),
            online.card_of(pb, case when a_first then db else da end))
        returning id into mid;
    delete from online.queue where player in (a, b);
    delete from online.rooms where host in (a, b);
    perform online.send(pa.topic, 'match', jsonb_build_object('match', mid));
    perform online.send(pb.topic, 'match', jsonb_build_object('match', mid));
    return mid;
end $$;

-- итог матча: рейтинг Эло (K = 32) — только рейтинговый бой без расхождений
-- и не больше пяти оценённых встреч одной пары за сутки
create or replace function online.finalize(p_id uuid, p_winner int, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare m online.matches; r1 int; r2 int; d int := 0; pairs int;
begin
    select * into m from online.matches where id = p_id for update;
    if m.id is null or m.state <> 'play' then return; end if;
    if m.mode = 'ranked' and p_winner in (1, 2) then
        if m.desync = 0 then
            select count(*) into pairs from online.matches x
                where x.state = 'done' and x.delta <> 0
                  and x.ended_at > now() - interval '1 day'
                  and ((x.p1 = m.p1 and x.p2 = m.p2) or (x.p1 = m.p2 and x.p2 = m.p1));
            if pairs < 5 then
                select rating into r1 from online.players where id = m.p1;
                select rating into r2 from online.players where id = m.p2;
                d := round(32 * ((case when p_winner = 1 then 1 else 0 end)
                    - 1 / (1 + power(10::numeric, (r2 - r1) / 400.0))));
                if d = 0 then d := case when p_winner = 1 then 1 else -1 end; end if;
            end if;
        end if;
        update online.players set rating = greatest(0, rating + d),
            wins = wins + (p_winner = 1)::int, losses = losses + (p_winner = 2)::int
            where id = m.p1;
        update online.players set rating = greatest(0, rating - d),
            wins = wins + (p_winner = 2)::int, losses = losses + (p_winner = 1)::int
            where id = m.p2;
    end if;
    update online.matches set state = 'done', winner = p_winner, reason = p_reason,
        delta = d, ended_at = now() where id = p_id;
    perform online.send(m.topic, 'over', jsonb_build_object('winner', p_winner,
        'reason', p_reason, 'delta', d));
end $$;

-- свести отчёты об итоге: оба согласны; проигравший признал сам; победитель
-- ждёт пропавшего; разошлись — спор без рейтинга
create or replace function online.settle(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m online.matches; rep int; seat int; foe_seen timestamptz;
begin
    select * into m from online.matches where id = p_id;
    if m.id is null or m.state <> 'play' or (m.rep1 is null and m.rep2 is null) then return; end if;
    if m.rep1 is not null and m.rep2 is not null then
        if m.rep1 = m.rep2 then perform online.finalize(p_id, m.rep1, 'base');
        else perform online.finalize(p_id, 0, 'dispute'); end if;
        return;
    end if;
    seat := case when m.rep1 is not null then 1 else 2 end;
    rep := coalesce(m.rep1, m.rep2);
    foe_seen := case when seat = 1 then m.seen2 else m.seen1 end;
    if rep = 3 - seat then perform online.finalize(p_id, rep, 'base');
    elsif m.rep_at < now() - interval '20 seconds' and foe_seen < now() - interval '20 seconds' then
        perform online.finalize(p_id, rep, 'base');
    elsif m.rep_at < now() - interval '90 seconds' then
        perform online.finalize(p_id, 0, 'dispute');
    end if;
end $$;

-- уборка: брошенные обоими бои, старые журналы, просроченные ожидания
create or replace function online.sweep() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
    for r in select id from online.matches where state = 'play'
        and greatest(seen1, seen2) < now() - interval '10 minutes' limit 50
    loop perform online.finalize(r.id, 0, 'gone'); end loop;
    delete from online.match_log l using online.matches m
        where l.match = m.id and m.state = 'done' and m.ended_at < now() - interval '3 days';
    delete from online.matches where state = 'done' and ended_at < now() - interval '90 days';
    delete from online.queue where polled < now() - interval '5 minutes';
    delete from online.rooms where polled < now() - interval '10 minutes';
    delete from online.signups where at < now() - interval '1 day';
    delete from online.tries where at < now() - interval '1 day';
end $$;

-- место игрока в матче (0 — чужой)
create or replace function online.seat_of(m online.matches, p uuid) returns int
language sql immutable set search_path = '' as $$
    select case when m.p1 = p then 1 when m.p2 = p then 2 else 0 end
$$;

create or replace function online.result_of(m online.matches, seat int) returns jsonb
language sql stable security definer set search_path = '' as $$
    select jsonb_build_object('state', m.state, 'winner', m.winner, 'reason', m.reason,
        'delta', case when seat = 1 then m.delta else -m.delta end,
        'rating', (select rating from online.players
            where id = case when seat = 1 then m.p1 else m.p2 end),
        'next', m.next,
        'ask', case when seat = 1 then m.re2 else m.re1 end)
$$;

create or replace function online.me(p online.players) returns jsonb
language sql stable security definer set search_path = '' as $$
    select jsonb_build_object('name', p.name, 'tag', p.tag, 'rating', p.rating,
        'wins', p.wins, 'losses', p.losses, 'topic', p.topic, 'pass', p.pass is not null,
        'match', online.active_match(p.id))
$$;

-- аккаунт целиком: коллекция, герои, колоды
create or replace function online.album(p online.players) returns jsonb
language sql stable security definer set search_path = '' as $$
    select jsonb_build_object(
        'cards', (select coalesce(jsonb_object_agg(card, n), '{}'::jsonb)
            from (select card, count(*) as n from online.cards where player = p.id group by card) c),
        'heroes', (select coalesce(jsonb_agg(hero), '[]'::jsonb)
            from online.heroes where player = p.id),
        'decks', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'n', name,
                'h', hero, 'c', cards) order by created_at, id), '[]'::jsonb)
            from online.decks where player = p.id))
$$;

-- подобрать пару стоящему в очереди: ближайший по рейтингу, тот же билд,
-- соперник опрашивал сервер не позже 12 секунд назад
create or replace function online.try_pair(p uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me online.queue; foe online.queue;
begin
    perform pg_advisory_xact_lock(446001);
    select * into me from online.queue where player = p;
    if me.player is null then return online.active_match(p); end if;
    select * into foe from online.queue q
        where q.ver = me.ver and q.player <> p and q.polled > now() - interval '12 seconds'
        order by abs(q.rating - me.rating), q.since limit 1;
    if foe.player is null then return null; end if;
    return online.new_match('ranked', me.ver, p, me.deck, foe.player, foe.deck, random() < 0.5);
end $$;

-- ── Функции для клиента ────────────────────────────────────────────────────
-- вход по имени и паролю, p_new — завести новый аккаунт. p_key — новый ключ,
-- который придумало устройство: впустив, сервер узнаёт его по нему
create or replace function public.sd_login(p_key text, p_name text, p_pass text, p_new boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; nm text := online.clean_name(p_name); er text;
begin
    if (online.who(p_key)).id is not null then return jsonb_build_object('ok', true); end if; -- повтор после обрыва
    if online.key_hash(p_key) is null then return jsonb_build_object('err', 'key'); end if;
    if nm is null then return jsonb_build_object('err', 'name'); end if;
    select * into me from online.players where lower(name) = lower(nm) order by pass is null limit 1;
    if p_new then
        er := case when me.id is not null then 'taken'
            when char_length(p_pass) between 6 and 64 then online.enroll(p_key, nm, p_pass) else 'short' end;
    else
        er := case when me.id is null then 'who' when me.pass is null then 'nopass' else online.pass_why(me, p_pass) end;
        if er is null then
            insert into online.devices (key_hash, player) values (online.key_hash(p_key), me.id);
            delete from online.devices where player = me.id and id not in ( -- помним десять последних
                select id from online.devices where player = me.id order by seen_at desc, id desc limit 10);
        end if;
    end if;
    return case when er is null then jsonb_build_object('ok', true) else jsonb_build_object('err', er) end;
end $$;

-- сменить имя (p_name) или пароль (p_pass, прежний — p_old; у аккаунта без пароля
-- его нет). Новый пароль завершает вход на остальных устройствах
create or replace function public.sd_account(p_key text, p_name text default null,
    p_pass text default null, p_old text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; nm text; er text;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    nm := case when p_name is null then me.name else online.clean_name(p_name) end;
    er := case when nm is null then 'name'
        when lower(nm) <> lower(me.name) and exists (select 1 from online.players where lower(name) = lower(nm)) then 'taken'
        when p_pass is null then null
        when char_length(p_pass) not between 6 and 64 then 'short'
        when me.pass is not null then online.pass_why(me, p_old) end;
    if er is null then
        begin
            update online.players set name = nm, pass = coalesce(online.pass_new(p_pass), pass)
                where id = me.id returning * into me;
        exception when unique_violation then er := 'taken'; end;
    end if;
    if er is not null then return jsonb_build_object('err', er); end if;
    if p_pass is not null then
        delete from online.devices where player = me.id and key_hash <> online.key_hash(p_key); end if;
    return online.me(me);
end $$;

-- выйти на этом устройстве; аккаунт без пароля не отпускаем: обратно не войти
create or replace function public.sd_logout(p_key text) returns jsonb
language sql security definer set search_path = '' as $$
    delete from online.devices d using online.players p
        where d.key_hash = online.key_hash(p_key) and p.id = d.player and p.pass is not null;
    select jsonb_build_object('ok', true)
$$;

-- аккаунт этого устройства; p_name — завести новый без пароля (игра до W450).
-- p_start {v, h, c, d} — стартовый набор этой версии игры: метка, герои, карты
-- {id: копий} и готовые колоды. Новому аккаунту он выдаётся сразу; сменился в
-- игре — добавляется недостающее (готовые колоды — только новому)
create or replace function public.sd_hello(p_key text, p_name text default null,
    p_start jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; nm text := online.clean_name(p_name); er text; m online.matches;
begin
    if online.key_hash(p_key) is null then return jsonb_build_object('err', 'key'); end if;
    me := online.who(p_key);
    if me.id is null then
        er := case when p_name is null then 'new' when nm is null then 'name' else online.enroll(p_key, nm, null) end;
        if er is not null then return jsonb_build_object('err', er); end if;
        me := online.who(p_key);
    end if;
    if p_start ->> 'v' <> me.starter then
        select * into me from online.players where id = me.id for update;
        if p_start ->> 'v' <> me.starter then
            perform online.credit(me.id, null, 0, p_start -> 'c', p_start -> 'h');
            if me.starter = '' and jsonb_typeof(p_start -> 'd') = 'array' then
                insert into online.decks (id, player, hero, cards, created_at)
                    select gen_random_uuid(), me.id, x.d ->> 'h', x.d -> 'c',
                        now() + x.i * interval '1 millisecond'
                    from jsonb_array_elements(p_start -> 'd') with ordinality x(d, i)
                    where x.i <= 20 and online.deck_ok(x.d);
            end if;
            update online.players set starter = left(p_start ->> 'v', 40) where id = me.id;
        end if;
    end if;
    if random() < 0.05 then perform online.sweep(); end if;
    -- there — бой прямо сейчас ведут с другого устройства: сам он не откроется
    select * into m from online.matches where id = online.active_match(me.id);
    return online.me(me) || online.album(me) || jsonb_build_object(
        'gains', (select gains from online.devices where id = online.device(p_key)),
        'there', m.id is not null and online.elsewhere(m, online.seat_of(m, me.id), p_key)
            and case when m.p1 = me.id then m.seen1 else m.seen2 end > now() - interval '20 seconds');
end $$;

-- добыто в обычной игре: карты {id: копий} и герои [id…], p_times и p_clock —
-- когда что добыто (online.got_at). p_n — номер посылки с этого устройства:
-- повтор после обрыва связи второй раз не зачтётся
create or replace function public.sd_gain(p_key text, p_n int, p_cards jsonb, p_heroes jsonb,
    p_times jsonb default null, p_clock bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; d online.devices;
begin
    me := online.who(p_key);
    perform 1 from online.players where id = me.id for update; -- вкладки и устройства — по очереди
    select * into d from online.devices where id = online.device(p_key);
    if d.id is null then return jsonb_build_object('err', 'auth'); end if;
    if p_n > d.gains then
        perform online.credit(me.id, d.id, p_n, p_cards, p_heroes, p_times, p_clock);
        update online.devices set gains = p_n where id = d.id;
        d.gains := p_n;
    end if;
    return jsonb_build_object('ok', true, 'n', d.gains);
end $$;

-- колода {n, h, c}: записать; без p_deck — удалить. Недособранная тоже годится:
-- для боя её проверят sd_find, sd_room и sd_join
create or replace function public.sd_deck(p_key text, p_id uuid, p_deck jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; nm text;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    if p_deck is null then
        delete from online.decks where id = p_id and player = me.id;
        return jsonb_build_object('ok', true);
    end if;
    if p_id is null or not online.deck_ok(p_deck) then return jsonb_build_object('err', 'deck'); end if;
    if (select count(*) from online.decks where player = me.id and id <> p_id) >= 100 then
        return jsonb_build_object('err', 'many'); end if;
    nm := left(regexp_replace(coalesce(p_deck ->> 'n', ''), '[[:cntrl:]]', '', 'g'), 24);
    insert into online.decks as o (id, player, name, hero, cards)
        values (p_id, me.id, nm, p_deck ->> 'h', p_deck -> 'c')
        on conflict (id) do update set name = excluded.name, hero = excluded.hero,
            cards = excluded.cards, saved_at = now() where o.player = me.id;
    return jsonb_build_object('ok', true);
end $$;

-- смена имени игрой до W450, с неё — sd_account
create or replace function public.sd_rename(p_key text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; nm text := online.clean_name(p_name); tries int := 0;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    if nm is null then return jsonb_build_object('err', 'name'); end if;
    loop
        begin
            update online.players set name = nm,
                tag = case when tries = 0 then tag else 1000 + floor(random() * 9000)::int end
                where id = me.id returning * into me;
            return online.me(me);
        exception when unique_violation then
            tries := tries + 1;
            if tries > 8 then return jsonb_build_object('err', 'name'); end if;
        end;
    end loop;
end $$;

-- лобби: сколько игроков рядом
create or replace function public.sd_lobby(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    return online.me(me) || jsonb_build_object(
        'online', (select count(*) from online.players where seen_at > now() - interval '60 seconds'),
        'search', (select count(*) from online.queue where polled > now() - interval '12 seconds'),
        'fights', (select count(*) from online.matches where state = 'play'
            and greatest(seen1, seen2) > now() - interval '60 seconds'));
end $$;

-- «Рейтинговая игра»: встать в очередь (или сразу получить матч). Колода —
-- не меньше 60 карт (юзер, W448; то же число — GAME_NET.RANKED_MIN)
create or replace function public.sd_find(p_key text, p_ver text, p_deck jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; mid uuid; er text;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    mid := online.active_match(me.id);
    if mid is not null then return jsonb_build_object('match', mid); end if;
    er := online.deck_why(me.id, p_deck, 60);
    if er is not null then return jsonb_build_object('err', er); end if;
    if coalesce(p_ver, '') !~ '^[A-Za-z0-9._-]{1,40}$' then return jsonb_build_object('err', 'ver'); end if;
    delete from online.rooms where host = me.id;
    insert into online.queue (player, ver, deck, rating) values (me.id, p_ver, p_deck, me.rating)
        on conflict (player) do update set ver = excluded.ver, deck = excluded.deck,
            rating = excluded.rating, since = now(), polled = now();
    mid := online.try_pair(me.id);
    if mid is not null then return jsonb_build_object('match', mid); end if;
    return jsonb_build_object('wait', true);
end $$;

-- опрос ожидания (очередь или комната): жив, не нашлось ли матча
create or replace function public.sd_wait(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; mid uuid; n int;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    mid := online.active_match(me.id);
    if mid is not null then return jsonb_build_object('match', mid); end if;
    update online.queue set polled = now() where player = me.id;
    if found then
        mid := online.try_pair(me.id);
        if mid is not null then return jsonb_build_object('match', mid); end if;
        select count(*) into n from online.queue where polled > now() - interval '12 seconds';
        return jsonb_build_object('wait', true, 'search', n);
    end if;
    update online.rooms set polled = now() where host = me.id;
    if found then return jsonb_build_object('wait', true); end if;
    return jsonb_build_object('idle', true);
end $$;

create or replace function public.sd_leave(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    perform pg_advisory_xact_lock(446001); -- не разминуться с подбором пары
    delete from online.queue where player = me.id;
    delete from online.rooms where host = me.id;
    return jsonb_build_object('ok', true, 'match', online.active_match(me.id));
end $$;

-- «Игра с другом»: комната с кодом из шести знаков без похожих букв. Размер
-- колоды не ограничен (юзер, W448)
create or replace function public.sd_room(p_key text, p_ver text, p_deck jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; mid uuid; er text; cd text; i int; tries int := 0;
    abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    mid := online.active_match(me.id);
    if mid is not null then return jsonb_build_object('match', mid); end if;
    er := online.deck_why(me.id, p_deck, 1);
    if er is not null then return jsonb_build_object('err', er); end if;
    if coalesce(p_ver, '') !~ '^[A-Za-z0-9._-]{1,40}$' then return jsonb_build_object('err', 'ver'); end if;
    delete from online.queue where player = me.id;
    delete from online.rooms where host = me.id or polled < now() - interval '10 minutes';
    loop
        cd := '';
        for i in 1..6 loop cd := cd || substr(abc, 1 + floor(random() * length(abc))::int, 1); end loop;
        begin
            insert into online.rooms (code, host, ver, deck) values (cd, me.id, p_ver, p_deck);
            return jsonb_build_object('code', cd);
        exception when unique_violation then
            tries := tries + 1;
            if tries > 8 then return jsonb_build_object('err', 'busy'); end if;
        end;
    end loop;
end $$;

create or replace function public.sd_join(p_key text, p_ver text, p_code text, p_deck jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; mid uuid; er text; r online.rooms;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    mid := online.active_match(me.id);
    if mid is not null then return jsonb_build_object('match', mid); end if;
    er := online.deck_why(me.id, p_deck, 1);
    if er is not null then return jsonb_build_object('err', er); end if;
    perform pg_advisory_xact_lock(446001);
    select * into r from online.rooms
        where code = upper(btrim(coalesce(p_code, ''))) and polled > now() - interval '30 seconds'
        for update;
    if r.code is null then return jsonb_build_object('err', 'room'); end if;
    if r.host = me.id then return jsonb_build_object('err', 'self'); end if;
    if r.ver <> p_ver then return jsonb_build_object('err', 'ver'); end if;
    return jsonb_build_object('match', online.new_match('friend', r.ver,
        r.host, r.deck, me.id, p_deck, random() < 0.5));
end $$;

-- матч целиком: зерно, колоды, место, журнал с p_from (страницами). Устройство
-- забирает бой себе, если его версия игры p_ver подходит (игра до W450 её не шлёт)
create or replace function public.sd_match(p_key text, p_match uuid, p_from int default 0,
    p_ver text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; m online.matches; my int;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    select * into m from online.matches where id = p_match;
    my := online.seat_of(m, me.id);
    if m.id is null or my = 0 then return jsonb_build_object('err', 'match'); end if;
    if m.state = 'play' then
        update online.matches set seen1 = case when my = 1 then now() else seen1 end,
            seen2 = case when my = 2 then now() else seen2 end,
            dev1 = case when my = 1 and coalesce(p_ver, ver) = ver then online.device(p_key) else dev1 end,
            dev2 = case when my = 2 and coalesce(p_ver, ver) = ver then online.device(p_key) else dev2 end
            where id = m.id returning * into m;
    end if;
    return online.result_of(m, my) || jsonb_build_object('id', m.id, 'topic', m.topic,
        'ver', m.ver, 'mode', m.mode, 'seed', m.seed, 'seat', my, 'i1', m.i1, 'i2', m.i2,
        'seq', m.seq,
        'n', (select coalesce(max(n), 0) from online.match_log l where l.match = m.id and l.seat = my),
        'log', (select coalesce(jsonb_agg(jsonb_build_object('q', x.seq, 's', x.seat, 'k', x.kind,
                'd', x.data) order by x.seq), '[]'::jsonb)
            from (select * from online.match_log l where l.match = m.id and l.seq > p_from
                order by l.seq limit 400) x));
end $$;

-- записать действия: p_rows = [{n, k, d}…] по порядку своего счётчика
create or replace function public.sd_push(p_key text, p_match uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; m online.matches; my int; r jsonb; rn int; rk text; rd jsonb;
    last int; q int; sz int; er text;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    select * into m from online.matches where id = p_match for update;
    my := online.seat_of(m, me.id);
    if m.id is null or my = 0 then return jsonb_build_object('err', 'match'); end if;
    if m.state <> 'play' then return online.result_of(m, my) || jsonb_build_object('err', 'over'); end if;
    if online.elsewhere(m, my, p_key) then return jsonb_build_object('err', 'twin'); end if;
    if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 60 then
        return jsonb_build_object('err', 'rows'); end if;
    select coalesce(max(l.n), 0) into last from online.match_log l where l.match = m.id and l.seat = my;
    q := m.seq;
    for r in select value from jsonb_array_elements(p_rows) loop
        rn := (r ->> 'n')::int; rk := r ->> 'k'; rd := coalesce(r -> 'd', '{}'::jsonb);
        continue when rn <= last; -- уже записано: повтор после обрыва
        sz := length(rd::text);
        er := case when rn is null or rn <> last + 1 then 'gap'
            when rk is null or rk not in ('act', 'turn', 'pass', 'sync', 'snap') then 'kind'
            when sz > (case when rk = 'snap' then 400000 else 6000 end) or q >= 6000 then 'size' end;
        exit when er is not null; -- записанное до ошибки остаётся в журнале
        q := q + 1; last := rn;
        insert into online.match_log (match, seq, seat, n, kind, data) values (m.id, q, my, rn, rk, rd);
        if rk = 'turn' then m.actor := my; m.turn_at := now();
        elsif rk = 'pass' then m.actor := 3 - my; m.turn_at := now();
        elsif rk = 'act' then m.actor := my;
        elsif rk = 'snap' then m.desync := m.desync + 1; end if;
        -- тяжёлую запись (снимок) канал не понесёт: только номер, тело — запросом
        perform online.send(m.topic, 'log', jsonb_build_object('q', q, 's', my, 'k', rk)
            || case when sz < 20000 then jsonb_build_object('d', rd) else '{}'::jsonb end);
    end loop;
    update online.matches set seq = q, actor = m.actor, turn_at = m.turn_at, desync = m.desync,
        last_at = now(),
        seen1 = case when my = 1 then now() else seen1 end,
        seen2 = case when my = 2 then now() else seen2 end where id = m.id;
    if er is not null then return jsonb_build_object('err', er, 'n', last, 'seq', q); end if;
    return jsonb_build_object('ok', true, 'seq', q, 'n', last);
end $$;

-- опрос матча: новые записи, итог, сколько секунд не видно соперника
create or replace function public.sd_pull(p_key text, p_match uuid, p_from int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; m online.matches; seat int;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    update online.matches set seen1 = case when p1 = me.id then now() else seen1 end,
        seen2 = case when p2 = me.id then now() else seen2 end
        where id = p_match and state = 'play' and (p1 = me.id or p2 = me.id);
    perform online.settle(p_match);
    select * into m from online.matches where id = p_match;
    seat := online.seat_of(m, me.id);
    if m.id is null or seat = 0 then return jsonb_build_object('err', 'match'); end if;
    if m.state = 'play' and online.elsewhere(m, seat, p_key) then return jsonb_build_object('err', 'twin'); end if;
    return online.result_of(m, seat) || jsonb_build_object('seq', m.seq, 'actor', m.actor,
        'away', round(extract(epoch from now() - case when seat = 1 then m.seen2 else m.seen1 end)),
        'idle', round(extract(epoch from now() - m.last_at)),
        'turn', round(extract(epoch from now() - m.turn_at)),
        'log', (select coalesce(jsonb_agg(jsonb_build_object('q', x.seq, 's', x.seat, 'k', x.kind,
                'd', x.data) order by x.seq), '[]'::jsonb)
            from (select * from online.match_log l where l.match = m.id and l.seq > p_from
                order by l.seq limit 400) x));
end $$;

-- итог по версии клиента (бой досчитан до конца)
create or replace function public.sd_finish(p_key text, p_match uuid, p_winner int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; m online.matches; seat int;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    select * into m from online.matches where id = p_match for update;
    seat := online.seat_of(m, me.id);
    if m.id is null or seat = 0 then return jsonb_build_object('err', 'match'); end if;
    if m.state = 'play' and p_winner in (1, 2) then
        update online.matches set
            rep1 = case when seat = 1 then p_winner else rep1 end,
            rep2 = case when seat = 2 then p_winner else rep2 end,
            rep_at = coalesce(rep_at, now()),
            seen1 = case when seat = 1 then now() else seen1 end,
            seen2 = case when seat = 2 then now() else seen2 end where id = m.id;
        perform online.settle(m.id);
        select * into m from online.matches where id = p_match;
    end if;
    return online.result_of(m, seat);
end $$;

create or replace function public.sd_concede(p_key text, p_match uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; m online.matches; seat int;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    select * into m from online.matches where id = p_match;
    seat := online.seat_of(m, me.id);
    if m.id is null or seat = 0 then return jsonb_build_object('err', 'match'); end if;
    perform online.finalize(m.id, 3 - seat, 'concede');
    select * into m from online.matches where id = p_match;
    return online.result_of(m, seat);
end $$;

-- соперник пропал (60 с) или тянет время (150 с без действий, 300 с на ход)
create or replace function public.sd_claim(p_key text, p_match uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; m online.matches; seat int; foe_seen timestamptz;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    select * into m from online.matches where id = p_match for update;
    seat := online.seat_of(m, me.id);
    if m.id is null or seat = 0 then return jsonb_build_object('err', 'match'); end if;
    foe_seen := case when seat = 1 then m.seen2 else m.seen1 end;
    if m.state = 'play' then
        if foe_seen < now() - interval '60 seconds' then
            perform online.finalize(m.id, seat, 'left');
        elsif m.actor <> seat and (m.last_at < now() - interval '150 seconds'
            or m.turn_at < now() - interval '300 seconds') then
            perform online.finalize(m.id, seat, 'timeout');
        else return online.result_of(m, seat) || jsonb_build_object('err', 'early'); end if;
        select * into m from online.matches where id = p_match;
    end if;
    return online.result_of(m, seat);
end $$;

-- эмоция: только живым каналом, не чаще раза в полторы секунды
create or replace function public.sd_emote(p_key text, p_match uuid, p_e int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; m online.matches; seat int;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    select * into m from online.matches where id = p_match;
    seat := online.seat_of(m, me.id);
    if m.id is null or seat = 0 or p_e not between 0 and 15 then return jsonb_build_object('err', 'match'); end if;
    if coalesce(case when seat = 1 then m.em1 else m.em2 end, 'epoch') > now() - interval '1.5 seconds' then
        return jsonb_build_object('err', 'early'); end if;
    update online.matches set em1 = case when seat = 1 then now() else em1 end,
        em2 = case when seat = 2 then now() else em2 end where id = m.id;
    perform online.send(m.topic, 'emote', jsonb_build_object('s', seat, 'e', p_e));
    return jsonb_build_object('ok', true);
end $$;

-- реванш дружеского боя теми же колодами: согласились оба — новый матч
create or replace function public.sd_rematch(p_key text, p_match uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players; m online.matches; seat int; mid uuid;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    select * into m from online.matches where id = p_match for update;
    seat := online.seat_of(m, me.id);
    if m.id is null or seat = 0 or m.state <> 'done' or m.mode <> 'friend'
        or m.ended_at < now() - interval '10 minutes' then
        return jsonb_build_object('err', 'match'); end if;
    if m.next is not null then return jsonb_build_object('match', m.next); end if;
    if online.active_match(m.p1) is not null or online.active_match(m.p2) is not null then
        return jsonb_build_object('err', 'busy'); end if;
    if seat = 1 then m.re1 := true; else m.re2 := true; end if;
    if m.re1 and m.re2 then -- первым ходит тот, кто прошлый бой начинал вторым
        mid := online.new_match('friend', m.ver,
            m.p2, jsonb_build_object('h', m.i2 ->> 'h', 'c', m.i2 -> 'c'),
            m.p1, jsonb_build_object('h', m.i1 ->> 'h', 'c', m.i1 -> 'c'), true);
    end if;
    update online.matches set re1 = m.re1, re2 = m.re2, next = mid where id = m.id;
    perform online.send(m.topic, 'rematch', jsonb_build_object('s', seat, 'match', mid));
    if mid is not null then return jsonb_build_object('match', mid); end if;
    return jsonb_build_object('wait', true);
end $$;

-- таблица рейтинга: первые 50 и своё место
create or replace function public.sd_top(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    return jsonb_build_object(
        'top', (select coalesce(jsonb_agg(jsonb_build_object('n', x.name, 't', x.tag, 'r', x.rating,
                'w', x.wins, 'l', x.losses, 'me', x.id = me.id) order by x.rating desc, x.wins desc, x.created_at), '[]'::jsonb)
            from (select * from online.players where wins + losses > 0
                order by rating desc, wins desc, created_at limit 50) x),
        'place', case when me.wins + me.losses > 0 then (select 1 + count(*) from online.players
            where wins + losses > 0 and (rating > me.rating
                or (rating = me.rating and (wins > me.wins
                    or (wins = me.wins and created_at < me.created_at))))) end,
        'total', (select count(*) from online.players where wins + losses > 0));
end $$;

-- последние 20 боёв игрока
create or replace function public.sd_history(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me online.players;
begin
    me := online.who(p_key);
    if me.id is null then return jsonb_build_object('err', 'auth'); end if;
    return jsonb_build_object('list', (select coalesce(jsonb_agg(jsonb_build_object(
            'mode', x.mode, 'reason', x.reason,
            'win', case when x.winner = 0 then 0 when x.winner = x.seat then 1 else -1 end,
            'delta', case when x.seat = 1 then x.delta else -x.delta end,
            'hero', case when x.seat = 1 then x.i1 ->> 'h' else x.i2 ->> 'h' end,
            'foe', case when x.seat = 1 then x.i2 - 'c' else x.i1 - 'c' end,
            'ago', round(extract(epoch from now() - x.ended_at))) order by x.ended_at desc), '[]'::jsonb)
        from (select m.*, case when m.p1 = me.id then 1 else 2 end as seat from online.matches m
            where m.state = 'done' and (m.p1 = me.id or m.p2 = me.id)
            order by m.ended_at desc limit 20) x));
end $$;

-- ── Права ──────────────────────────────────────────────────────────────────
revoke all on all functions in schema online from public, anon, authenticated;
do $$
declare f record;
begin
    for f in select p.oid::regprocedure as sig from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'sd\_%'
    loop
        execute format('revoke all on function %s from public', f.sig);
        execute format('grant execute on function %s to anon, authenticated', f.sig);
    end loop;
end $$;
notify pgrst, 'reload schema';
