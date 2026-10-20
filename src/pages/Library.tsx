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
    <Link to={`/exercices/${encodeURIComponent(e.id)}`} className="flex items-center gap-3 py-2.5 hairline active:opacity-70">
      <ExerciseThumb exercise={e} className="size-11" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{e.name}</p>
        <p className="truncate text-sm text-soft">{[...e.muscles, e.equipment].filter(Boolean).join(', ')}</p>
      </div>
      <Icon name="right" className="size-4 text-faint" strokeWidth={1.75} />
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
          <Link to="/exercices/nouveau" className="glass flex size-10 items-center justify-center rounded-full" aria-label="Nouvel exercice">
            <Icon name="plus" className="size-5" strokeWidth={1.75} />
          </Link>
        }
      />
      <div className="px-4">
        <div className="glass mb-4 flex rounded-full p-1">
          {([false, true] as const).map((v) => (
            <button
              key={String(v)}
              onClick={() => setParams(v ? { vue: 'postes' } : {}, { replace: true })}
              aria-pressed={byStation === v}
              className={`flex-1 rounded-full py-1.5 text-[15px] transition ${byStation === v ? 'chrome font-semibold' : 'text-soft'}`}
            >
              {v ? 'Par machine / poste' : 'Tous'}
            </button>
          ))}
        </div>
        <ExerciseFilters query={query} setQuery={setQuery} group={group} setGroup={setGroup} gear={gear} setGear={setGear} />
        <p className="mt-4 text-sm text-soft">
          {list.length} exercices{byStation ? `, ${stations.length} postes` : ''}
        </p>
        {byStation ? (
          <div className="panel mt-2">
            {stations.map(([name, items]) => (
              <details
                key={name}
                id={`poste-${name}`}
                open={filtering || name === openStation}
                className="group scroll-mt-24 hairline"
              >
                <summary className="flex cursor-pointer list-none items-center gap-3 py-3.5">
                  <span className="flex-1 font-semibold">{name}</span>
                  <span className="text-sm text-soft">{items.length}</span>
                  <Icon name="down" className="size-4 text-faint transition-transform group-open:rotate-180" strokeWidth={1.75} />
                </summary>
                <ul className="mb-3 rounded-2xl bg-white/[0.04] px-3">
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
          <ul className="panel mt-2">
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
    <div>
      <h2 className="section">Sur le même poste</h2>
      <p className="text-soft">{station}</p>
      <ul className="panel mt-3">
        {others.slice(0, 6).map((e) => (
          <li key={e.id}>
            <ExerciseRow e={e} />
          </li>
        ))}
      </ul>
      {others.length > 6 && (
        <Link
          to={`/exercices?vue=postes&poste=${encodeURIComponent(station)}`}
          className="mt-3 block text-[15px] text-praline"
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
          <Link to={`/exercices/${encodeURIComponent(exercise.id)}/modifier`} className="glass flex size-10 items-center justify-center rounded-full" aria-label="Modifier">
            <Icon name="edit" className="size-5" strokeWidth={1.75} />
          </Link>
        }
      />
      <div className="flex flex-col gap-8 px-4">
        <ExerciseMedia exercise={exercise} />
        <dl className="panel grid grid-cols-[7.5rem_1fr] gap-y-2 py-4 text-[15px]">
          <dt className="text-soft">Muscles</dt>
          <dd>{exercise.muscles.join(', ')}</dd>
          {exercise.secondary_muscles.length > 0 && (
            <>
              <dt className="text-soft">En soutien</dt>
              <dd>{exercise.secondary_muscles.join(', ')}</dd>
            </>
          )}
          <dt className="text-soft">Poste</dt>
          <dd>{stationOf(exercise)}</dd>
          {exercise.level && (
            <>
              <dt className="text-soft">Niveau</dt>
              <dd>{exercise.level}</dd>
            </>
          )}
        </dl>
        {exercise.cue && <p className="glass rounded-[22px] px-4 py-3 text-[17px] font-medium">{exercise.cue}</p>}
        {exercise.instructions.length > 0 && (
          <div>
            <h2 className="section">Comment faire</h2>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-soft">
              {exercise.instructions.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
        )}
        <div className="panel grid grid-cols-3 py-4">
          <div>
            <p className="chrome-text font-display text-[26px] leading-none font-semibold">{exercise.default_rest_s ? formatDuration(exercise.default_rest_s) : '–'}</p>
            <p className="mt-1 text-sm text-soft">de repos</p>
          </div>
          <div>
            <p className="chrome-text font-display text-[26px] leading-none font-semibold">{exercise.default_tempo ?? '–'}</p>
            <p className="mt-1 text-sm text-soft">tempo</p>
          </div>
          <div>
            <p className="chrome-text font-display text-[26px] leading-none font-semibold">{exercise.mode === 'time' ? 'Durée' : 'Reps'}</p>
            <p className="mt-1 text-sm text-soft">mesure</p>
          </div>
        </div>
        <Link to={`/suivi/${encodeURIComponent(exercise.id)}`} className="btn-ghost self-start">
          Voir ma progression
        </Link>
        <SameStation exercise={exercise} />
        {exercise.images.length > 0 && !exercise.created_by && (
          <p className="text-sm text-faint">Images : free-exercise-db, domaine public.</p>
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
      <div className="flex flex-col gap-5 px-4">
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
                aria-pressed={muscles.includes(m)}
                className={`rounded-full px-3 py-1.5 text-[15px] transition ${muscles.includes(m) ? 'chrome font-semibold' : 'glass-lite text-ink'}`}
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
          <input id="ex-cue" className="field" value={cue} onChange={(e) => setCue(e.target.value)} placeholder="Dos droit" />
        </div>
        <div>
          <label className="label" htmlFor="ex-steps">Étapes (une par ligne)</label>
          <textarea id="ex-steps" className="field" rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} />
        </div>
        <div className="panel flex flex-col gap-4 py-4">
          <h2 className="section">Vidéo</h2>
          <div>
            <label className="label" htmlFor="ex-yt">Lien YouTube (en ligne uniquement)</label>
            <input id="ex-yt" className="field" type="url" value={youtube} onChange={(e) => setYoutube(e.target.value)} placeholder="https://youtu.be/…" />
          </div>
          {appMode === 'cloud' ? (
            <div>
              <span className="label">Ta propre vidéo (courte, idéalement &lt; 20 s)</span>
              <label className="btn-ghost cursor-pointer">
                <Icon name="video" /> {uploading ? 'Envoi…' : videoUrl && !videoUrl.startsWith('/media/') ? 'Remplacer la vidéo' : 'Filmer ou choisir une vidéo'}
                <input type="file" accept="video/*" className="hidden" disabled={uploading} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
              </label>
              {videoUrl && <p className="mt-2 truncate text-sm text-pistachio">Vidéo ajoutée : {videoUrl.split('/').pop()}</p>}
            </div>
          ) : (
            <p className="text-soft">L'envoi de tes propres vidéos demande la synchro (Supabase).</p>
          )}
        </div>
        {error && <p className="text-raspberry">{error}</p>}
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
