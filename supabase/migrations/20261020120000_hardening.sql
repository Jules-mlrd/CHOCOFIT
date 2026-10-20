-- Durcissement suite à l'audit de sécurité Supabase.

-- Chemin de recherche figé pour la fonction de synchro.
alter function public.tg_sync_row() set search_path = public;

-- Les fonctions d'aide aux règles d'accès ne servent qu'aux comptes connectés.
-- (Elles doivent rester exécutables par `authenticated`, car les règles RLS les appellent.)
revoke execute on function public.can_access(uuid) from public, anon;
revoke execute on function public.is_coach() from public, anon;
revoke execute on function public.is_member() from public, anon;
revoke execute on function public.my_coach_id() from public, anon;
grant execute on function public.can_access(uuid) to authenticated;
grant execute on function public.is_coach() to authenticated;
grant execute on function public.is_member() to authenticated;
grant execute on function public.my_coach_id() to authenticated;
