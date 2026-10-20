-- Inscription sans code d'invitation : le premier compte devient coach,
-- les suivants sont rattachés automatiquement au coach (un seul coach dans l'app).
-- Un code reste accepté s'il est fourni (il doit alors être valide).
create or replace function public.join_app(p_name text, p_code text default null)
returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  inv public.invites;
  coach uuid;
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

  if nullif(trim(coalesce(p_code, '')), '') is not null then
    select * into inv from invites
    where code = upper(trim(p_code)) and used_by is null
    for update;
    if not found then
      raise exception 'Code d''invitation invalide ou déjà utilisé';
    end if;
    coach := inv.coach_id;
  else
    select id into coach from profiles
    where role = 'coach' and not deleted
    order by created_at
    limit 1;
    if coach is null then
      raise exception 'Aucun coach dans l''app';
    end if;
  end if;

  insert into profiles (id, display_name, role, coach_id)
  values (auth.uid(), coalesce(nullif(trim(p_name), ''), 'Athlète'), 'athlete', coach)
  returning * into me;

  if inv.code is not null then
    update invites set used_by = me.id, used_at = now() where code = inv.code;
  end if;
  return me;
end;
$$;

revoke execute on function public.join_app(text, text) from public, anon;
grant execute on function public.join_app(text, text) to authenticated;
