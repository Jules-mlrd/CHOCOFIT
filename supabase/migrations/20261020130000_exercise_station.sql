-- Poste de la salle où se fait l'exercice (ex. « Poulies (vis-à-vis) », « Smith machine »),
-- pour regrouper les exercices par machine dans l'app.
alter table public.exercises add column if not exists station text;
