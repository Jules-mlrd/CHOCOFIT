# Chocofit

*[English version](README.md)*

Application iPhone de suivi fitness, pour toi et les 2-3 personnes que tu coaches : programmes personnalisés, planning, séances avec vidéo par exercice, saisie des charges et suivi de la progression. Elle marche **sans réseau**.

C'est une **web app installable (PWA)** : gratuite, sans compte Apple Developer. On l'ouvre dans Safari puis on l'ajoute à l'écran d'accueil, et elle s'utilise ensuite comme une app normale.

## Fonctionnalités

- **Aujourd'hui** : séance du jour, séances en retard et à venir.
- **Planning** : vue semaine ou mois. Appui long sur une séance pour la glisser à un autre jour. Les séances peuvent aussi être dupliquées, répétées chaque semaine ou marquées comme sautées.
- **Séance** : exercices avec séries, reps (ou durée), charge, repos, tempo et consigne. On peut les réordonner.
- **Mode séance en direct** : vidéo en boucle, charges pré-remplies (dernière série ou dernière séance), minuteur de repos avec son et écran maintenu allumé. Chrono intégré pour les exercices en durée.
- **Bibliothèque** : 318 exercices en français, calés sur le matériel des salles **Basic-Fit** (machines Matrix et Technogym) et **Fitness Park** (Technogym, Hammer Strength, Gym80, Eleiko). On y trouve les machines guidées et à disques, les poulies, la Smith, les poids libres, la zone fonctionnelle et le cardio. On filtre par muscle et par matériel. La vue **Par machine / poste** regroupe les exercices faisables sur chaque machine ou zone (65 postes), et chaque fiche liste les autres exercices du même poste. Chaque exercice a un clip de 15 s et des consignes. Quand la base d'images libre n'a pas de photo de la machine exacte (pendulum, belt squat, presse verticale…), le clip montre un mouvement équivalent et le signale. Tu peux créer tes propres exercices, avec un lien YouTube ou ta propre vidéo.
- **Suivi** : volume par semaine, records, 1RM estimé et historique par exercice.
- **Coaching** : tes clients créent leur compte depuis le lien de l'app et sont rattachés à toi automatiquement. Tu vois et modifies leur planning et leurs résultats, et tu peux copier un programme d'une personne à l'autre. Tout le monde peut tout modifier.
- **Hors-ligne** : tout est enregistré sur le téléphone et se synchronise au retour du réseau. En cas de conflit, la modification la plus récente gagne.

## Mise en ligne (gratuit, environ 15 minutes)

> **Déjà fait pour ce dépôt** : le projet Supabase `CHOCOFIT` est créé, toutes les migrations de `supabase/migrations/` y sont appliquées, et l'app y est reliée via [`.env.production`](.env.production). Ce fichier ne contient que l'URL et la clé publique (anon), qui sont publiques par conception ; ce sont les règles d'accès qui protègent les données. **Ne jamais y mettre la clé secrète.** Les étapes ci-dessous servent à refaire l'installation depuis zéro.

### 1. Supabase (comptes et synchro)

1. Crée un compte sur [supabase.com](https://supabase.com), puis **New project** (offre gratuite, région Europe).
2. Va dans **SQL Editor** et lance, dans l'ordre, chaque fichier de [`supabase/migrations/`](supabase/migrations/).
3. Va dans **Authentication > Sign In / Providers > Email** et désactive **Confirm email**. C'est plus simple pour 4 personnes, et le service d'e-mails gratuit est très limité.
4. Dans [`.env.production`](.env.production), mets le **Project URL** et la clé **anon public** (Project Settings > API).

### 2. Vercel (hébergement de l'app)

1. Crée un compte sur [vercel.com](https://vercel.com) avec ton compte GitHub.
2. Clique sur **Add New > Project** et choisis le dépôt `CHOCOFIT`. Vercel détecte Vite tout seul, et il n'y a aucune variable à saisir.
3. Clique sur **Deploy**. Tu obtiens une adresse du type `https://chocofit-xxx.vercel.app`.
4. Dans Supabase, va dans **Authentication > URL Configuration** et mets cette adresse dans **Site URL**.

À chaque modification poussée sur GitHub, Vercel remet l'app à jour, et les iPhones récupèrent la nouvelle version tout seuls.

### 3. Garder Supabase éveillé

Un projet Supabase gratuit se met en pause après 7 jours sans activité. La tâche [`keepalive.yml`](.github/workflows/keepalive.yml) le réveille deux fois par semaine avec les valeurs de `.env.production`. Il n'y a rien à configurer.

À chaque nouvelle migration dans `supabase/migrations/`, il faut l'appliquer sur le projet Supabase **avant** de déployer l'app.

### 4. Installer sur iPhone

1. Ouvre l'adresse Vercel dans **Safari** (pas Chrome).
2. Touche **Partager**, puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. Ouvre Chocofit depuis l'icône et crée ton compte. **Le tout premier compte devient le coach.**
4. Pour ajouter un client : **Profil > Inviter un athlète** partage le lien de l'app. Le client crée son compte (prénom, email, mot de passe) et il est rattaché à toi automatiquement.

> Il faut se connecter **dans l'app installée** : sur iPhone, l'app de l'écran d'accueil ne partage pas sa session avec Safari.

Sans les variables Supabase, l'app fonctionne en **mode local** : tout reste sur le téléphone, sans comptes ni synchro. C'est pratique pour l'essayer.

## Développement

```bash
npm install
npm run dev            # http://localhost:5173 (mode local sans .env.local)
npm test               # tests unitaires (synchro, calculs, planning)
./scripts/test_db.sh   # tests du schéma SQL et de la sécurité (Postgres local)
npm run test:e2e       # parcours complets sur un iPhone 15 simulé
```

Pour se connecter à Supabase en local, copie `.env.example` en `.env.local` et remplis les deux valeurs.

### Organisation

| Dossier | Contenu |
|---|---|
| `src/db/` | Base locale (IndexedDB via Dexie) et file des modifs à envoyer |
| `src/sync/` | Synchronisation avec Supabase (envoi, réception, conflits) |
| `src/domain/` | Logique métier : planning (déplacer, copier, répéter) et statistiques (1RM, volume, records) |
| `src/pages/` | Écrans |
| `supabase/` | Schéma SQL, règles d'accès et tests |
| `scripts/` | Construction de la bibliothèque d'exercices et génération des clips |

### Exercices et clips

- `scripts/exercises_fr.json` liste les exercices choisis, avec leurs noms et consignes en français.
- `python3 scripts/build_exercises.py` télécharge les images depuis [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (domaine public) et génère `src/data/exercises.seed.json`.
- `python3 scripts/make_clips.py` génère un clip MP4 par exercice (ffmpeg + Pillow). Le clip alterne les deux positions au rythme du tempo, avec le nom et le point clé incrustés. Ce sont des animations faites à partir de photos, pas des vidéos filmées.

Après avoir modifié la liste des exercices, augmente `SEED_VERSION` dans `src/data/seed.ts` pour que les téléphones récupèrent la nouvelle version.
