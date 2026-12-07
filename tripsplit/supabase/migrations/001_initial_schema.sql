-- TripSplit schema. Run this ONE file in the Supabase SQL Editor (safe on an empty project).
-- Auth: the app uses Supabase *anonymous* sign-ins (Authentication -> Providers -> enable
-- "Allow anonymous sign-ins"). Every browser gets a stable user id; trips are joined by code.
-- All multi-row writes go through SECURITY DEFINER functions (RPCs) so they are atomic and
-- validated on the server; tables only expose SELECT (plus a few admin updates) via RLS.

create type public.trip_role as enum ('admin','member');
create type public.trip_status as enum ('active','closed');
create type public.member_status as enum ('active','inactive','removed');
create type public.expense_category as enum ('stay','food','transport','activities','shopping','other');
create type public.split_type as enum ('equal','exact');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Traveller',
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  origin text not null,
  destination text not null,
  start_date date not null,
  end_date date not null,
  base_currency char(3) not null default 'INR',
  status public.trip_status not null default 'active',
  invite_code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table public.trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null, -- null = guest added by an admin
  display_name text not null,
  role public.trip_role not null default 'member',
  status public.member_status not null default 'active',
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  unique (trip_id, user_id),
  check (left_at is null or left_at >= joined_at)
);

-- mode_to_next = travel mode of the journey from THIS stop to the NEXT stop.
create table public.trip_stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  position integer not null,
  name text not null,
  arrival_at timestamptz,
  departure_at timestamptz,
  duration_minutes integer,
  notes text,
  mode_to_next text not null default 'car/cab'
    check (mode_to_next in ('car/cab','bus','train','flight','bike/two-wheeler','walking')),
  created_at timestamptz not null default now()
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  category public.expense_category not null default 'other',
  expense_at timestamptz not null default now(),
  paid_by_member_id uuid not null references public.trip_members(id),
  split_type public.split_type not null default 'equal',
  is_fixed boolean not null default false,  -- pre-booked / known-in-advance cost
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.expense_shares (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.trip_members(id),
  amount_minor bigint not null check (amount_minor >= 0),
  explicitly_included boolean not null default false,
  unique (expense_id, member_id)
);

create index expenses_trip_date_idx on public.expenses(trip_id, expense_at);
create index trip_stops_order_idx on public.trip_stops(trip_id, position);
create index members_trip_idx on public.trip_members(trip_id);
create index members_user_idx on public.trip_members(user_id);
create index shares_expense_idx on public.expense_shares(expense_id);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;
create trigger trips_updated_at before update on public.trips
for each row execute function public.set_updated_at();
create trigger expenses_updated_at before update on public.expenses
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- helpers
create or replace function public.is_trip_member(target_trip uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trip_members tm
    where tm.trip_id = target_trip and tm.user_id = auth.uid() and tm.status <> 'removed');
$$;
create or replace function public.is_trip_admin(target_trip uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trip_members tm
    where tm.trip_id = target_trip and tm.user_id = auth.uid()
      and tm.role = 'admin' and tm.status <> 'removed');
$$;

-- A trip must always keep at least one active admin.
create or replace function public.keep_one_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and old.status = 'active'
     and (new.role <> 'admin' or new.status <> 'active' or new.left_at is not null)
     and not exists (select 1 from public.trip_members
                     where trip_id = old.trip_id and id <> old.id
                       and role = 'admin' and status = 'active' and left_at is null) then
    raise exception 'A trip needs at least one active admin. Make someone else admin first.';
  end if;
  return new;
end; $$;
create trigger members_keep_admin before update on public.trip_members
for each row execute function public.keep_one_admin();

-- ---------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_stops enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;

create policy "profile self read" on public.profiles for select using (id = auth.uid());
create policy "profile self write" on public.profiles for insert with check (id = auth.uid());
create policy "profile self update" on public.profiles for update using (id = auth.uid());

create policy "members read trips" on public.trips for select using (public.is_trip_member(id));
create policy "admins update trips" on public.trips for update
  using (public.is_trip_admin(id)) with check (public.is_trip_admin(id));

create policy "members read roster" on public.trip_members for select using (public.is_trip_member(trip_id));
create policy "admins add guests" on public.trip_members for insert
  with check (public.is_trip_admin(trip_id) and user_id is null);
create policy "admins update roster" on public.trip_members for update
  using (public.is_trip_admin(trip_id)) with check (public.is_trip_admin(trip_id));

create policy "members read stops" on public.trip_stops for select using (public.is_trip_member(trip_id));
create policy "members edit stops" on public.trip_stops for update
  using (public.is_trip_member(trip_id)) with check (public.is_trip_member(trip_id));

create policy "members read expenses" on public.expenses for select using (public.is_trip_member(trip_id));
create policy "members read shares" on public.expense_shares for select using (
  exists (select 1 from public.expenses e where e.id = expense_id and public.is_trip_member(e.trip_id)));

-- ---------------------------------------------------------------- RPCs
create or replace function public.create_trip(
  p_name text, p_origin text, p_destination text, p_start date, p_end date,
  p_currency text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_trip uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_origin), '') = '' or coalesce(trim(p_destination), '') = '' then
    raise exception 'Name, origin and destination are required';
  end if;
  if p_end < p_start then raise exception 'End date is before start date'; end if;
  insert into trips (name, origin, destination, start_date, end_date, base_currency, created_by)
    values (trim(p_name), trim(p_origin), trim(p_destination), p_start, p_end, upper(coalesce(p_currency, 'INR')), v_uid)
    returning id into v_trip;
  -- creator is an admin who is "present" from the start of the trip (or now, if it already started)
  insert into trip_members (trip_id, user_id, display_name, role, joined_at)
    values (v_trip, v_uid, coalesce(nullif(trim(p_display_name), ''), 'Traveller'), 'admin',
            least(now(), p_start::timestamptz));
  insert into trip_stops (trip_id, position, name) values (v_trip, 0, trim(p_origin)), (v_trip, 1, trim(p_destination));
  return v_trip;
end; $$;

create or replace function public.preview_trip(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t trips;
begin
  select * into t from trips where invite_code = upper(trim(p_code));
  if not found then return null; end if;
  return jsonb_build_object('id', t.id, 'name', t.name, 'origin', t.origin, 'destination', t.destination,
    'startDate', t.start_date, 'endDate', t.end_date, 'status', t.status,
    'memberCount', (select count(*) from trip_members where trip_id = t.id and status = 'active'));
end; $$;

create or replace function public.join_trip(p_code text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); t trips;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  select * into t from trips where invite_code = upper(trim(p_code));
  if not found then raise exception 'That join code does not exist'; end if;
  if exists (select 1 from trip_members where trip_id = t.id and user_id = v_uid) then return t.id; end if;
  if t.status = 'closed' then raise exception 'This trip is closed'; end if;
  insert into trip_members (trip_id, user_id, display_name, joined_at)  -- join time = now()
    values (t.id, v_uid, coalesce(nullif(trim(p_display_name), ''), 'Traveller'), now());
  return t.id;
end; $$;

-- A member marks THEMSELVES as left from a given moment.
create or replace function public.leave_trip(p_trip uuid, p_when timestamptz default now())
returns void language plpgsql security definer set search_path = public as $$
begin
  update trip_members set status = 'inactive', left_at = greatest(coalesce(p_when, now()), joined_at)
   where trip_id = p_trip and user_id = auth.uid() and status = 'active';
end; $$;

create or replace function public.add_stop(
  p_trip uuid, p_index integer, p_name text, p_arrival timestamptz, p_duration integer,
  p_notes text, p_mode text, p_prev_mode text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_count integer; v_idx integer; v_id uuid; v_status trip_status;
begin
  if not is_trip_member(p_trip) then raise exception 'Not a member of this trip'; end if;
  select status into v_status from trips where id = p_trip for update; -- serialises concurrent route edits
  if v_status = 'closed' then raise exception 'This trip is closed'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Stop name is required'; end if;
  select count(*) into v_count from trip_stops where trip_id = p_trip;
  v_idx := greatest(0, least(coalesce(p_index, v_count), v_count));
  update trip_stops set position = position + 1 where trip_id = p_trip and position >= v_idx;
  insert into trip_stops (trip_id, position, name, arrival_at, duration_minutes,
                          departure_at, notes, mode_to_next)
    values (p_trip, v_idx, trim(p_name), p_arrival, p_duration,
            case when p_arrival is not null and p_duration is not null
                 then p_arrival + make_interval(mins => p_duration) end,
            p_notes, coalesce(p_mode, 'car/cab'))
    returning id into v_id;
  if p_prev_mode is not null and v_idx > 0 then
    update trip_stops set mode_to_next = p_prev_mode where trip_id = p_trip and position = v_idx - 1;
  end if;
  return v_id;
end; $$;

create or replace function public.remove_stop(p_stop uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_trip uuid; v_status trip_status; v_count integer;
begin
  select trip_id into v_trip from trip_stops where id = p_stop;
  if v_trip is null then return; end if;
  if not is_trip_member(v_trip) then raise exception 'Not a member of this trip'; end if;
  select status into v_status from trips where id = v_trip for update;
  if v_status = 'closed' then raise exception 'This trip is closed'; end if;
  select count(*) into v_count from trip_stops where trip_id = v_trip;
  if v_count <= 2 then raise exception 'A route needs at least an origin and a destination'; end if;
  delete from trip_stops where id = p_stop;
  with r as (select id, row_number() over (order by position) - 1 as rn from trip_stops where trip_id = v_trip)
    update trip_stops s set position = r.rn from r where s.id = r.id;
end; $$;

create or replace function public.reorder_stops(p_trip uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare v_status trip_status; v_count integer; v_match integer;
begin
  if not is_trip_member(p_trip) then raise exception 'Not a member of this trip'; end if;
  select status into v_status from trips where id = p_trip for update;
  if v_status = 'closed' then raise exception 'This trip is closed'; end if;
  select count(*) into v_count from trip_stops where trip_id = p_trip;
  select count(*) into v_match from trip_stops where trip_id = p_trip and id = any (p_ids);
  if v_count <> coalesce(array_length(p_ids, 1), 0) or v_match <> v_count then
    raise exception 'The route was changed by someone else. Refreshing...';
  end if;
  update trip_stops s set position = o.ord - 1
    from unnest(p_ids) with ordinality as o(id, ord)
   where s.id = o.id and s.trip_id = p_trip;
end; $$;

-- Insert or update an expense and its shares atomically, with server-side validation.
create or replace function public.save_expense(
  p_trip uuid, p_expense uuid, p_title text, p_amount bigint, p_category text,
  p_at timestamptz, p_paid_by uuid, p_split text, p_fixed boolean, p_shares jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); me trip_members; t trips; m trip_members; x jsonb;
  v_id uuid; v_sum bigint := 0; v_n integer := 0; v_ids uuid[] := '{}'; v_mid uuid; v_amt bigint; v_elig boolean;
begin
  select * into me from trip_members where trip_id = p_trip and user_id = v_uid and status <> 'removed';
  if not found then raise exception 'Not a member of this trip'; end if;
  select * into t from trips where id = p_trip for share;
  if t.status = 'closed' then raise exception 'This trip is closed'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Title is required'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be positive'; end if;
  if not exists (select 1 from trip_members where id = p_paid_by and trip_id = p_trip) then
    raise exception 'Payer is not part of this trip';
  end if;
  if p_shares is null or jsonb_typeof(p_shares) <> 'array' or jsonb_array_length(p_shares) = 0 then
    raise exception 'Choose at least one person to split with';
  end if;

  -- validate every share first
  for x in select * from jsonb_array_elements(p_shares) loop
    v_mid := (x->>'member_id')::uuid; v_amt := (x->>'amount_minor')::bigint;
    if v_amt < 0 then raise exception 'Negative share'; end if;
    if v_mid = any (v_ids) then raise exception 'Duplicate person in split'; end if;
    v_ids := v_ids || v_mid; v_sum := v_sum + v_amt; v_n := v_n + 1;
    select * into m from trip_members where id = v_mid and trip_id = p_trip;
    if not found then raise exception 'Split includes someone outside this trip'; end if;
    v_elig := m.status <> 'removed' and p_at >= m.joined_at and (m.left_at is null or p_at <= m.left_at);
    if not v_elig and not (coalesce(p_fixed, false) or me.role = 'admin') then
      raise exception '% was not on the trip at that time. Only an admin can include them.', m.display_name;
    end if;
  end loop;
  if v_sum <> p_amount then raise exception 'Shares add up to % but the amount is %', v_sum, p_amount; end if;

  if p_expense is null then
    insert into expenses (trip_id, title, amount_minor, currency, category, expense_at, paid_by_member_id, split_type, is_fixed, created_by)
      values (p_trip, trim(p_title), p_amount, t.base_currency, p_category::expense_category, p_at, p_paid_by,
              p_split::split_type, coalesce(p_fixed, false), v_uid)
      returning id into v_id;
  else
    update expenses set title = trim(p_title), amount_minor = p_amount, category = p_category::expense_category,
           expense_at = p_at, paid_by_member_id = p_paid_by, split_type = p_split::split_type, is_fixed = coalesce(p_fixed, false)
     where id = p_expense and trip_id = p_trip returning id into v_id;
    if v_id is null then raise exception 'Expense not found'; end if;
    delete from expense_shares where expense_id = v_id;
  end if;

  for x in select * from jsonb_array_elements(p_shares) loop
    v_mid := (x->>'member_id')::uuid;
    select * into m from trip_members where id = v_mid;
    v_elig := p_at >= m.joined_at and (m.left_at is null or p_at <= m.left_at);
    insert into expense_shares (expense_id, member_id, amount_minor, explicitly_included)
      values (v_id, v_mid, (x->>'amount_minor')::bigint, not v_elig);
  end loop;
  return v_id;
end; $$;

create or replace function public.delete_expense(p_expense uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e expenses; t trips;
begin
  select * into e from expenses where id = p_expense;
  if not found then return; end if;
  select * into t from trips where id = e.trip_id;
  if not is_trip_member(e.trip_id) then raise exception 'Not a member of this trip'; end if;
  if t.status = 'closed' then raise exception 'This trip is closed'; end if;
  if e.created_by <> auth.uid() and not is_trip_admin(e.trip_id) then
    raise exception 'Only the person who added it, or an admin, can delete an expense';
  end if;
  delete from expenses where id = p_expense;
end; $$;

grant execute on function public.create_trip(text, text, text, date, date, text, text) to authenticated;
grant execute on function public.preview_trip(text) to authenticated;
grant execute on function public.join_trip(text, text) to authenticated;
grant execute on function public.leave_trip(uuid, timestamptz) to authenticated;
grant execute on function public.add_stop(uuid, integer, text, timestamptz, integer, text, text, text) to authenticated;
grant execute on function public.remove_stop(uuid) to authenticated;
grant execute on function public.reorder_stops(uuid, uuid[]) to authenticated;
grant execute on function public.save_expense(uuid, uuid, text, bigint, text, timestamptz, uuid, text, boolean, jsonb) to authenticated;
grant execute on function public.delete_expense(uuid) to authenticated;

-- ---------------------------------------------------------------- realtime
do $$ begin
  begin alter publication supabase_realtime add table public.trips; exception when others then null; end;
  begin alter publication supabase_realtime add table public.trip_members; exception when others then null; end;
  begin alter publication supabase_realtime add table public.trip_stops; exception when others then null; end;
  begin alter publication supabase_realtime add table public.expenses; exception when others then null; end;
  begin alter publication supabase_realtime add table public.expense_shares; exception when others then null; end;
end $$;
