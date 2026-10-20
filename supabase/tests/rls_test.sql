-- Tests du schéma : rôles, invitations, RLS, synchro « dernière modif gagne ».
\set ON_ERROR_STOP 1

insert into auth.users values
  ('00000000-0000-0000-0000-00000000000c'), -- coach
  ('00000000-0000-0000-0000-00000000000a'), -- athlète A
  ('00000000-0000-0000-0000-00000000000b'), -- athlète B
  ('00000000-0000-0000-0000-00000000000e'), -- intrus avec un faux code
  ('00000000-0000-0000-0000-00000000000d'); -- athlète inscrit sans code

create function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
end $$;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not coalesce(cond, false) then raise exception 'ÉCHEC: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;

set role authenticated;

-- 1. Le premier compte devient coach
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.assert((select role from public.join_app('Jules')) = 'coach', 'premier compte = coach');

-- 2. Un code faux est refusé
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin
  perform public.join_app('Intrus', 'XXXXXX');
  raise exception 'ÉCHEC: intrus accepté';
exception when raise_exception then
  if sqlerrm like 'ÉCHEC%' then raise; end if;
  raise notice 'ok: intrus refusé (%)', sqlerrm;
end $$;

-- 3. Un athlète ne peut pas créer d'invitation ; le coach oui
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
create temp table codes as select public.create_invite() as c union all select public.create_invite();
grant select on codes to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.assert((select role from public.join_app('Alice', (select lower(c) from codes limit 1))) = 'athlete', 'A rejoint avec un code (insensible à la casse)');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.assert((select role from public.join_app('Bob', (select c from codes offset 1 limit 1))) = 'athlete', 'B rejoint avec un autre code');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
do $$ begin
  perform public.join_app('Intrus', (select c from codes limit 1));
  raise exception 'ÉCHEC: code réutilisé';
exception when raise_exception then
  if sqlerrm like 'ÉCHEC%' then raise; end if;
  raise notice 'ok: code déjà utilisé refusé';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  perform public.create_invite();
  raise exception 'ÉCHEC: athlète a créé une invitation';
exception when raise_exception then
  if sqlerrm like 'ÉCHEC%' then raise; end if;
  raise notice 'ok: athlète ne peut pas inviter';
end $$;

-- 4. Données : A écrit ses séances, B ne les voit pas, le coach si
insert into public.sessions (id, owner_id, title, scheduled_date, updated_at)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'Séance A', '2026-10-20', '2026-10-20T10:00:00Z');

do $$ begin
  insert into public.sessions (id, owner_id, title) values (gen_random_uuid(), '00000000-0000-0000-0000-00000000000b', 'Pirate');
  raise exception 'ÉCHEC: A écrit chez B';
exception when insufficient_privilege then raise notice 'ok: A ne peut pas écrire chez B';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.assert((select count(*) from public.sessions) = 0, 'B ne voit pas les séances de A');
select pg_temp.assert((select count(*) from public.profiles) = 2, 'B voit son profil et celui du coach seulement');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.assert((select count(*) from public.sessions) = 1, 'le coach voit la séance de A');
select pg_temp.assert((select count(*) from public.profiles) = 3, 'le coach voit tous ses athlètes');

-- 5. Le coach modifie la séance de A (plus récent) : accepté
update public.sessions set title = 'Séance A (coach)', updated_at = '2026-10-20T11:00:00Z'
where id = '11111111-1111-1111-1111-111111111111';

-- 6. A pousse une version plus ancienne (faite hors-ligne avant) : ignorée
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.sessions (id, owner_id, title, updated_at)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'Ancienne version', '2026-10-20T10:30:00Z')
on conflict (id) do update set title = excluded.title, updated_at = excluded.updated_at;
select pg_temp.assert((select title from public.sessions) = 'Séance A (coach)', 'la modif la plus récente gagne');

-- 7. Une version plus récente passe et met à jour synced_at
create temp table before_sync as select synced_at from public.sessions;
insert into public.sessions (id, owner_id, title, updated_at)
values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'Nouvelle version', '2026-10-20T12:00:00Z')
on conflict (id) do update set title = excluded.title, updated_at = excluded.updated_at;
select pg_temp.assert((select title from public.sessions) = 'Nouvelle version', 'version plus récente acceptée');
select pg_temp.assert((select s.synced_at > b.synced_at from public.sessions s, before_sync b), 'synced_at avance');

-- 8. Exercices partagés : tout membre peut lire/écrire
insert into public.exercises (id, name) values ('custom-1', 'Mon exo');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.assert((select count(*) from public.exercises) = 1, 'B voit les exercices partagés');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.assert((select count(*) from public.exercises) = 0, 'un non-membre ne voit rien');

-- 9. Un athlète ne peut pas changer son rôle
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  update public.profiles set role = 'coach' where id = auth.uid();
  raise exception 'ÉCHEC: rôle modifié';
exception when insufficient_privilege then raise notice 'ok: rôle non modifiable';
end $$;

-- Sans code : rattaché automatiquement au coach, comme athlète
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
select pg_temp.assert(
  (select role = 'athlete' and coach_id = '00000000-0000-0000-0000-00000000000c' from public.join_app('Dan')),
  'inscription sans code = athlète du coach'
);

reset role;
do $$ begin raise notice 'TOUS LES TESTS SQL PASSENT'; end $$;
