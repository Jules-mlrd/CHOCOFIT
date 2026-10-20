-- Chocofit : schéma initial
-- À coller dans Supabase > SQL Editor (ou `supabase db push`).
--
-- Principe de la synchro :
--  * chaque ligne porte `updated_at` (heure de la modif, posée par le téléphone)
--    et `deleted` (suppression douce) ;
--  * `synced_at` est posé par le serveur à chaque écriture : les téléphones
--    récupèrent les lignes dont `synced_at` est plus récent que leur dernier passage ;
--  * en cas de conflit, la modification la plus récente (`updated_at`) gagne.

-- ---------------------------------------------------------------------------
-- Profils (un par compte)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  role text not null check (role in ('coach', 'athlete')),
  coach_id uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

create table public.invites (
  code text primary key,
  coach_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  used_by uuid references public.profiles (id),
  used_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Bibliothèque d'exercices (partagée entre le coach et ses athlètes)
-- ---------------------------------------------------------------------------
create table public.exercises (
  id text primary key,
  name text not null,
  category text not null default 'strength',
  muscles text[] not null default '{}',
  secondary_muscles text[] not null default '{}',
  equipment text,
  level text,
  cue text,
  instructions text[] not null default '{}',
  images text[] not null default '{}',
  video_url text,
  youtube_url text,
  mode text not null default 'reps' check (mode in ('reps', 'time')),
  default_rest_s integer,
  default_tempo text,
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

-- ---------------------------------------------------------------------------
-- Programmes, séances, exercices de séance, séries réalisées
-- `owner_id` = l'athlète à qui appartiennent les données.
-- Pas de clés étrangères entre ces tables : en hors-ligne, l'ordre d'arrivée
-- des lignes n'est pas garanti.
-- ---------------------------------------------------------------------------
create table public.programs (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  start_date date,
  notes text,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

create table public.sessions (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  program_id uuid,
  title text not null,
  scheduled_date date,
  position integer not null default 0,
  status text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  notes text,
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

create table public.session_exercises (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null,
  exercise_id text not null,
  position integer not null default 0,
  sets integer not null default 3,
  mode text not null default 'reps' check (mode in ('reps', 'time')),
  target_reps text,
  target_duration_s integer,
  target_load_kg numeric,
  rest_s integer,
  tempo text,
  notes text,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

create table public.set_logs (
  id uuid primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null,
  session_exercise_id uuid not null,
  exercise_id text not null,
  set_index integer not null,
  reps integer,
  duration_s integer,
  load_kg numeric,
  rpe numeric,
  done_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp()
);

create index on public.exercises (synced_at);
create index on public.programs (owner_id, synced_at);
create index on public.sessions (owner_id, synced_at);
create index on public.session_exercises (owner_id, synced_at);
create index on public.set_logs (owner_id, synced_at);
create index on public.profiles (synced_at);

-- ---------------------------------------------------------------------------
-- Déclencheur de synchro : pose synced_at, et ignore une écriture plus
-- ancienne que ce qui est déjà en base (la dernière modif gagne).
-- ---------------------------------------------------------------------------
create or replace function public.tg_sync_row() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'exercises', 'programs', 'sessions', 'session_exercises', 'set_logs'] loop
    execute format(
      'create trigger sync_row before insert or update on public.%I for each row execute function public.tg_sync_row()', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fonctions d'accès
-- ---------------------------------------------------------------------------
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and not deleted);
$$;

create or replace function public.is_coach() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'coach' and not deleted);
$$;

create or replace function public.my_coach_id() returns uuid
language sql stable security definer set search_path = public as $$
  select coach_id from profiles where id = auth.uid();
$$;

-- Vrai si l'utilisateur connecté peut lire/écrire les données de `owner`.
create or replace function public.can_access(owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select owner = auth.uid()
      or exists (
        select 1 from profiles p
        where p.id = owner and p.coach_id = auth.uid() and public.is_coach()
      );
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.exercises enable row level security;
alter table public.programs enable row level security;
alter table public.sessions enable row level security;
alter table public.session_exercises enable row level security;
alter table public.set_logs enable row level security;

-- Profils : je vois le mien, ceux de mes athlètes, et celui de mon coach.
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid()
  or coach_id = auth.uid()
  or id = public.my_coach_id()
);
-- On ne peut modifier que son nom (le rôle et le coach passent par les fonctions plus bas).
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated;
grant update (display_name, updated_at) on public.profiles to authenticated;

create policy invites_select on public.invites for select to authenticated using (coach_id = auth.uid());

create policy exercises_select on public.exercises for select to authenticated using (public.is_member());
create policy exercises_insert on public.exercises for insert to authenticated with check (public.is_member());
create policy exercises_update on public.exercises for update to authenticated
  using (public.is_member()) with check (public.is_member());

do $$
declare t text;
begin
  foreach t in array array['programs', 'sessions', 'session_exercises', 'set_logs'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.can_access(owner_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_access(owner_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_access(owner_id)) with check (public.can_access(owner_id))', t || '_update', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Rejoindre l'app : le tout premier compte devient le coach ; les suivants
-- doivent fournir un code d'invitation créé par le coach.
-- ---------------------------------------------------------------------------
create or replace function public.join_app(p_name text, p_code text default null)
returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  inv public.invites;
begin
  if auth.uid() is null then
    raise exception 'Non connecté';
  end if;

  select * into me from profiles where id = auth.uid();
  if found then
    return me;
  end if;

  lock table profiles in share row exclusive mode;

  if not exists (select 1 from profiles) then
    insert into profiles (id, display_name, role)
    values (auth.uid(), coalesce(nullif(trim(p_name), ''), 'Coach'), 'coach')
    returning * into me;
    return me;
  end if;

  select * into inv from invites
  where code = upper(trim(coalesce(p_code, ''))) and used_by is null
  for update;
  if not found then
    raise exception 'Code d''invitation invalide ou déjà utilisé';
  end if;

  insert into profiles (id, display_name, role, coach_id)
  values (auth.uid(), coalesce(nullif(trim(p_name), ''), 'Athlète'), 'athlete', inv.coach_id)
  returning * into me;

  update invites set used_by = me.id, used_at = now() where code = inv.code;
  return me;
end;
$$;

create or replace function public.create_invite() returns text
language plpgsql security definer set search_path = public as $$
declare
  c text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if not public.is_coach() then
    raise exception 'Réservé au coach';
  end if;
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from invites where code = c);
  end loop;
  insert into invites (code, coach_id) values (c, auth.uid());
  return c;
end;
$$;

revoke execute on function public.join_app(text, text) from public, anon;
revoke execute on function public.create_invite() from public, anon;
grant execute on function public.join_app(text, text) to authenticated;
grant execute on function public.create_invite() to authenticated;

-- ---------------------------------------------------------------------------
-- Stockage des vidéos perso (lecture publique, écriture réservée aux membres)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('exercise-media', 'exercise-media', true)
on conflict (id) do nothing;

create policy exercise_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'exercise-media' and public.is_member());
create policy exercise_media_update on storage.objects for update to authenticated
  using (bucket_id = 'exercise-media' and public.is_member());
