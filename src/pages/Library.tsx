import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { ExerciseFilters, GEAR_GROUPS, MUSCLE_GROUPS, useFilteredExercises } from '../components/ExercisePicker'
import { ExerciseMedia, ExerciseThumb } from '../components/ExerciseMedia'
import { Icon } from '../components/Icon'
import { BackButton, Empty, PageHeader } from '../components/Layout'
import { newId, patchRow, putRow } from '../db/repo'
import type { Exercise, Mode } from '../db/types'
import { formatDuration } from '../domain/stats'
import { useExercise, useExercises } from '../hooks/data'
import { supabase } from '../lib/supabase'

export function stationOf(e: Exercise): string {
  return e.station || e.equipment || 'Autre'
}

function ExerciseRow({ e }: { e: Exercise }) {
  return (
    <Link to={`/exercices/${encodeURIComponent(e.id)}`} className="flex items-center gap-3 rounded-xl p-2 active:bg-cocoa-800">
      <ExerciseThumb exercise={e} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{e.name}</p>
        <p className="truncate text-xs text-muted">{[...e.muscles, e.equipment].filter(Boolean).join(' · ')}</p>
      </div>
      <Icon name="right" className="size-4 text-muted" />
    </Link>
  )
}

export function Library() {
  const [params, setParams] = useSearchParams()
  const byStation = params.get('vue') === 'postes'
  const openStation = params.get('poste')
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [gear, setGear] = useState<string | null>(null)
  const list = useFilteredExercises(query, group, gear)
  const stations = useMemo(() => {
    const map = new Map<string, Exercise[]>()
    for (const e of list) map.set(stationOf(e), [...(map.get(stationOf(e)) ?? []), e])
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b, 'fr'))
  }, [list])
  const filtering = !!(query || group || gear)

  useEffect(() => {
    if (byStation && openStation) document.getElementById(`poste-${openStation}`)?.scrollIntoView({ block: 'start' })
  }, [byStation, openStation])

  return (
    <>
      <PageHeader
        title="Exercices"
        right={
          <Link to="/exercices/nouveau" className="rounded-full bg-caramel p-2 text-cocoa-950" aria-label="Nouvel exercice">
            <Icon name="plus" />
          </Link>
        }
      />
      <div className="px-4">
        <div className="mb-3 grid grid-cols-2 rounded-xl bg-cocoa-800 p-1">
          {([false, true] as const).map((v) => (
            <button
              key={String(v)}
              onClick={() => setParams(v ? { vue: 'postes' } : {}, { replace: true })}
              className={`rounded-lg py-1.5 text-sm font-semibold ${byStation === v ? 'bg-cocoa-600' : 'text-muted'}`}
            >
              {v ? 'Par machine / poste' : 'Tous'}
            </button>
          ))}
        </div>
        <ExerciseFilters query={query} setQuery={setQuery} group={group} setGroup={setGroup} gear={gear} setGear={setGear} />
        <p className="mt-3 mb-1 text-xs text-muted">
          {list.length} exercices{byStation ? ` · ${stations.length} postes` : ''}
        </p>
        {byStation ? (
          <div className="flex flex-col gap-2">
            {stations.map(([name, items]) => (
              <details
                key={name}
                id={`poste-${name}`}
                open={filtering || name === openStation}
                className="scroll-mt-40 rounded-2xl bg-cocoa-800/60"
              >
                <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
                  <span className="flex-1 font-semibold">{name}</span>
                  <span className="chip">{items.length}</span>
                </summary>
                <ul className="flex flex-col gap-1 px-1 pb-2">
                  {items.map((e) => (
                    <li key={e.id}>
                      <ExerciseRow e={e} />
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        ) : (
          <ul className="flex flex-col gap-1">
            {list.map((e) => (
              <li key={e.id}>
                <ExerciseRow e={e} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

function SameStation({ exercise }: { exercise: Exercise }) {
  const all = useExercises()
  const station = stationOf(exercise)
  const others = (all ?? []).filter((e) => e.id !== exercise.id && stationOf(e) === station)
  if (!others.length) return null
  return (
    <div className="card">
      <h2 className="font-bold">Sur le même poste</h2>
      <p className="mb-2 text-sm text-muted">{station}</p>
      <ul className="flex flex-col gap-1">
        {others.slice(0, 6).map((e) => (
          <li key={e.id}>
            <ExerciseRow e={e} />
          </li>
        ))}
      </ul>
      {others.length > 6 && (
        <Link
          to={`/exercices?vue=postes&poste=${encodeURIComponent(station)}`}
          className="mt-2 block text-center text-sm font-semibold text-caramel"
        >
          Voir les {others.length + 1} exercices de ce poste
        </Link>
      )}
    </div>
  )
}

export function ExerciseDetail() {
  const { id } = useParams()
  const exercise = useExercise(id)
  const navigate = useNavigate()
  if (exercise === null || exercise?.deleted) return <Empty icon="dumbbell" title="Exercice introuvable" />
  if (!exercise) return null
  return (
    <>
      <PageHeader
        title={exercise.name}
        back={<BackButton onClick={() => navigate(-1)} />}
        right={
          <Link to={`/exercices/${encodeURIComponent(exercise.id)}/modifier`} className="rounded-full bg-cocoa-800 p-2" aria-label="Modifier">
            <Icon name="edit" />
          </Link>
        }
      />
      <div className="flex flex-col gap-4 px-4">
        <ExerciseMedia exercise={exercise} />
        <div className="flex flex-wrap gap-2">
          {exercise.muscles.map((m) => (
            <span key={m} className="chip bg-caramel/15 text-caramel">{m}</span>
          ))}
          {exercise.secondary_muscles.map((m) => (
            <span key={m} className="chip">{m}</span>
          ))}
          <span className="chip">{stationOf(exercise)}</span>
          {exercise.equipment && exercise.equipment !== stationOf(exercise) && <span className="chip">{exercise.equipment}</span>}
          {exercise.level && <span className="chip">{exercise.level}</span>}
        </div>
        {exercise.cue && <p className="card font-semibold text-caramel">💡 {exercise.cue}</p>}
        {exercise.instructions.length > 0 && (
          <div className="card">
            <h2 className="mb-2 font-bold">Comment faire</h2>
            <ol className="list-decimal space-y-1.5 pl-5 text-muted">
              {exercise.instructions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
        )}
        <div className="card grid grid-cols-3 text-center text-sm">
          <div>
            <p className="font-bold">{exercise.mode === 'time' ? 'Durée' : 'Reps'}</p>
            <p className="text-xs text-muted">Type</p>
          </div>
          <div>
            <p className="font-bold">{exercise.default_rest_s ? formatDuration(exercise.default_rest_s) : '–'}</p>
            <p className="text-xs text-muted">Repos conseillé</p>
          </div>
          <div>
            <p className="font-bold">{exercise.default_tempo ?? '–'}</p>
            <p className="text-xs text-muted">Tempo</p>
          </div>
        </div>
        <Link to={`/suivi/${encodeURIComponent(exercise.id)}`} className="btn-ghost">
          <Icon name="chart" /> Voir la progression
        </Link>
        <SameStation exercise={exercise} />
        {exercise.images.length > 0 && !exercise.created_by && (
          <p className="text-center text-xs text-muted">Images : free-exercise-db (domaine public)</p>
        )}
      </div>
    </>
  )
}

const ALL_MUSCLES = [...new Set(MUSCLE_GROUPS.flatMap((g) => g.muscles))]
const ALL_EQUIPMENT = GEAR_GROUPS.flatMap((g) => g.equipment)

export function ExerciseEdit() {
  const { id } = useParams()
  const isNew = !id
  const existing = useExercise(id)
  if (!isNew && existing === undefined) return null
  if (!isNew && !existing) return <Empty icon="dumbbell" title="Exercice introuvable" />
  return <ExerciseForm key={existing?.id ?? 'new'} existing={existing ?? null} />
}

function ExerciseForm({ existing }: { existing: Exercise | null }) {
  const navigate = useNavigate()
  const { me, mode: appMode } = useAuth()
  const [name, setName] = useState(existing?.name ?? '')
  const [muscles, setMuscles] = useState<string[]>(existing?.muscles ?? [])
  const [equipment, setEquipment] = useState(existing?.equipment ?? '')
  const [station, setStation] = useState(existing?.station ?? '')
  const allExercises = useExercises()
  const knownStations = useMemo(() => [...new Set((allExercises ?? []).map(stationOf))].sort((a, b) => a.localeCompare(b, 'fr')), [allExercises])
  const [category, setCategory] = useState(existing?.category ?? 'musculation')
  const [mode, setMode] = useState<Mode>(existing?.mode ?? 'reps')
  const [rest, setRest] = useState(String(existing?.default_rest_s ?? 90))
  const [tempo, setTempo] = useState(existing?.default_tempo ?? '')
  const [cue, setCue] = useState(existing?.cue ?? '')
  const [steps, setSteps] = useState((existing?.instructions ?? []).join('\n'))
  const [youtube, setYoutube] = useState(existing?.youtube_url ?? '')
  const [videoUrl, setVideoUrl] = useState(existing?.video_url ?? null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [freshId] = useState(() => `perso-${newId()}`)
  const exerciseId = existing?.id ?? freshId

  async function upload(file: File) {
    if (!supabase) return
    setUploading(true)
    setError('')
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4'
      const path = `${exerciseId}/${Date.now()}.${ext}`
      const { error: err } = await supabase.storage.from('exercise-media').upload(path, file, { contentType: file.type || 'video/mp4' })
      if (err) throw err
      setVideoUrl(supabase.storage.from('exercise-media').getPublicUrl(path).data.publicUrl)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    if (!name.trim()) return setError('Donne un nom à l’exercice.')
    const row = {
      id: exerciseId,
      name: name.trim(),
      category,
      muscles,
      secondary_muscles: existing?.secondary_muscles ?? [],
      equipment: equipment.trim() || null,
      station: station.trim() || null,
      level: existing?.level ?? null,
      cue: cue.trim() || null,
      instructions: steps.split('\n').map((s) => s.trim()).filter(Boolean),
      images: existing?.images ?? [],
      video_url: videoUrl,
      youtube_url: youtube.trim() || null,
      mode,
      default_rest_s: Number(rest) || null,
      default_tempo: tempo.trim() || null,
      created_by: existing ? existing.created_by : (me?.id ?? null),
    }
    await putRow('exercises', row)
    navigate(`/exercices/${encodeURIComponent(exerciseId)}`, { replace: true })
  }

  return (
    <>
      <PageHeader title={existing ? 'Modifier' : 'Nouvel exercice'} back={<BackButton onClick={() => navigate(-1)} />} />
      <div className="flex flex-col gap-4 px-4">
        <div>
          <label className="label" htmlFor="ex-name">Nom</label>
          <input id="ex-name" className="field" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <span className="label">Muscles travaillés</span>
          <div className="flex flex-wrap gap-2">
            {ALL_MUSCLES.map((m) => (
              <button
                key={m}
                onClick={() => setMuscles(muscles.includes(m) ? muscles.filter((x) => x !== m) : [...muscles, m])}
                className={`rounded-full px-3 py-1.5 text-sm ${muscles.includes(m) ? 'bg-caramel text-cocoa-950' : 'bg-cocoa-800 text-muted'}`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="ex-station">Machine / poste</label>
          <input
            id="ex-station"
            className="field"
            list="known-stations"
            value={station}
            onChange={(e) => setStation(e.target.value)}
            placeholder="ex. Poulies (vis-à-vis)"
          />
          <datalist id="known-stations">
            {knownStations.map((st) => (
              <option key={st} value={st} />
            ))}
          </datalist>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="ex-eq">Matériel</label>
            <select id="ex-eq" className="field" value={equipment} onChange={(e) => setEquipment(e.target.value)}>
              <option value="">—</option>
              {ALL_EQUIPMENT.map((eq) => (
                <option key={eq}>{eq}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ex-cat">Catégorie</label>
            <select id="ex-cat" className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
              {['musculation', 'cardio', 'pliométrie', 'étirement'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ex-mode">Mesure</label>
            <select id="ex-mode" className="field" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              <option value="reps">Répétitions</option>
              <option value="time">Durée</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ex-rest">Repos (s)</label>
            <input id="ex-rest" className="field" inputMode="numeric" value={rest} onChange={(e) => setRest(e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className="label" htmlFor="ex-tempo">Tempo (descente-pause-montée)</label>
            <input id="ex-tempo" className="field" value={tempo} onChange={(e) => setTempo(e.target.value)} placeholder="3-0-1" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="ex-cue">Point clé</label>
          <input id="ex-cue" className="field" value={cue} onChange={(e) => setCue(e.target.value)} placeholder="Dos droit…" />
        </div>
        <div>
          <label className="label" htmlFor="ex-steps">Étapes (une par ligne)</label>
          <textarea id="ex-steps" className="field" rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} />
        </div>
        <div className="card flex flex-col gap-3">
          <h2 className="font-bold">Vidéo</h2>
          <div>
            <label className="label" htmlFor="ex-yt">Lien YouTube (en ligne uniquement)</label>
            <input id="ex-yt" className="field" type="url" value={youtube} onChange={(e) => setYoutube(e.target.value)} placeholder="https://youtu.be/…" />
          </div>
          {appMode === 'cloud' ? (
            <div>
              <span className="label">Ta propre vidéo (courte, idéalement &lt; 20 s)</span>
              <label className="btn-ghost w-full cursor-pointer">
                <Icon name="video" /> {uploading ? 'Envoi…' : videoUrl && !videoUrl.startsWith('/media/') ? 'Remplacer la vidéo' : 'Filmer ou choisir une vidéo'}
                <input type="file" accept="video/*" className="hidden" disabled={uploading} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
              </label>
              {videoUrl && <p className="mt-1 truncate text-xs text-mint">Vidéo : {videoUrl.split('/').pop()}</p>}
            </div>
          ) : (
            <p className="text-sm text-muted">L'envoi de tes propres vidéos est disponible une fois la synchro (Supabase) configurée.</p>
          )}
        </div>
        {error && <p className="text-sm text-berry">{error}</p>}
        <button className="btn-primary" onClick={save} disabled={uploading}>
          Enregistrer
        </button>
        {existing && (
          <button
            className="btn-danger"
            onClick={async () => {
              if (!confirm('Supprimer cet exercice de la bibliothèque ?')) return
              await patchRow('exercises', existing.id, { deleted: true })
              navigate('/exercices', { replace: true })
            }}
          >
            <Icon name="trash" /> Supprimer
          </button>
        )}
      </div>
    </>
  )
}
