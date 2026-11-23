-- Valeurs prévues série par série (reps, charge, durée), enregistrées dès qu'on les modifie,
-- même si la séance n'est pas encore faite. Tableau JSON : [{ "reps": 10, "load_kg": 60, "duration_s": null }, …]
alter table public.session_exercises add column if not exists set_plan jsonb;
