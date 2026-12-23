<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.webp"><img src=".github/assets/banner-light.webp" alt="Chocofit, an offline-first workout planner and tracker" width="100%"></picture>
</p>

<p align="center">
  <a href="https://chocofit.vercel.app"><b>Live demo</b></a> ·
  <a href="#run-it-locally">Run locally</a> ·
  <a href="README.fr.md">Documentation en français</a>
</p>

**Chocofit** is a workout planner and training log built for one coach and the two or three people they train.
It is a **Progressive Web App**: open it in Safari, add it to the home screen, and it behaves like a native
iPhone app, free and without an Apple Developer account. Everything works **offline** and syncs when the
network comes back.

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens-dark.webp"><img src=".github/assets/screens-light.webp" alt="Chocofit screens: planning, session editor, live session, exercise library, progress"></picture>

## Features

- **Planning.** Week or month view. Long-press a session to drag it to another day; duplicate it, repeat it
  every week or mark it as skipped.
- **Session editor.** Sets, reps (or duration), load, rest, tempo and a coaching cue for each exercise, reordered
  by drag and drop.
- **Live session.** A looping clip of the movement, loads pre-filled from the last set or the last session, a rest
  timer with sound, the screen kept awake, and a stopwatch for timed exercises.
- **Exercise library.** 318 exercises (in French) matched to the equipment of two French gym chains, Basic-Fit
  and Fitness Park, filterable by muscle and equipment. A *by machine* view groups them by station (65 stations).
  Each exercise has a 15-second clip and cues, and you can add your own with a YouTube link or a video.
- **Progress.** Sessions per week, volume, records, estimated one-rep max (Epley formula) and per-exercise history.
- **Coaching.** Athletes sign up from the app link and are attached to the coach automatically. The coach sees and
  edits their planning and results, and can copy a program from one person to another.

## How it works

```mermaid
flowchart LR
  subgraph phone["iPhone · installed PWA"]
    UI["React UI"] -->|reads and writes| DB[("IndexedDB<br/>Dexie")]
    DB --> OB["Outbox<br/>pending changes"]
    SW["Service worker<br/>offline cache"]
  end
  OB -->|push| SB[("Supabase<br/>Postgres · Auth · RLS")]
  SB -->|pull, paginated| DB
```

- The interface only talks to the **local database**, so every screen works without a network.
- Each change is queued in an **outbox**. A sync pass pushes the queue, then pulls what changed on the server since
  the last pass. Every row carries an `updated_at` timestamp and **the most recent write wins**.
- Access control lives in **Postgres Row Level Security**: the Supabase URL and public *anon* key in
  `.env.production` are safe to ship, and the SQL test suite checks the access rules.
- A scheduled GitHub Actions workflow pings the free Supabase project twice a week so it is never paused.

## Tech stack

| Layer | Tools |
|---|---|
| Interface | React 19, TypeScript, React Router 7, Tailwind CSS 4, dnd-kit, Recharts, Paper Shaders |
| Local data | Dexie 4 on IndexedDB, outbox queue, last-write-wins merge |
| Backend | Supabase: Postgres, Auth, Row Level Security, SQL migrations |
| PWA | vite-plugin-pwa (Workbox service worker), Wake Lock API |
| Tests | Vitest (sync, statistics, planning), SQL tests of the schema and access rules, Playwright end-to-end tests on an emulated iPhone 15 |
| CI/CD | GitHub Actions (type check, unit, SQL and end-to-end tests), Vercel |
| Content | Python scripts: exercise photos from the public-domain [free-exercise-db](https://github.com/yuhonas/free-exercise-db), clips generated with ffmpeg and Pillow |

## Run it locally

```bash
npm install
npm run dev            # http://localhost:5173, local mode, no account needed
npm test               # unit tests (sync, statistics, planning)
./scripts/test_db.sh   # SQL schema and security tests on a local Postgres
npm run test:e2e       # end-to-end flows on an emulated iPhone 15
```

Without Supabase variables the app runs in **local mode**: data stays on the device, with no accounts and no sync.
To connect your own Supabase project, copy `.env.example` to `.env.local` and fill in the two values. The full setup
guide (Supabase, Vercel, installing on an iPhone) is in [README.fr.md](README.fr.md).

## Project structure

| Folder | Content |
|---|---|
| `src/db/` | Local database (Dexie) and outbox of changes to send |
| `src/sync/` | Synchronisation with Supabase: push, pull, conflict resolution |
| `src/domain/` | Business logic: planning (move, copy, repeat) and statistics (1RM, volume, records) |
| `src/pages/` | Screens |
| `supabase/` | SQL schema, access rules and their tests |
| `scripts/` | Exercise library build and clip generation |
| `e2e/` | Playwright scenarios |

## Notes

- Exercise clips are animations made from two photos of the movement, not filmed videos. When the free image base
  has no photo of the exact machine, the clip shows an equivalent movement and says so.
- The screenshots above were taken in local mode with demo data.

## License

[MIT](LICENSE). Exercise photos come from free-exercise-db, which is in the public domain.

<details>
<summary>🇫🇷 En bref</summary>

Chocofit est une application de suivi fitness pour un coach et les deux ou trois personnes qu'il entraîne :
programmes, planning, séances avec une vidéo par exercice, saisie des charges et suivi de la progression. C'est une
web app installable (PWA) qui fonctionne sans réseau et se synchronise avec Supabase au retour de la connexion.
Documentation complète, mise en ligne comprise : [README.fr.md](README.fr.md).

</details>
