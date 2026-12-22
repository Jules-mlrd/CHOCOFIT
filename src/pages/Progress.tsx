import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameMonth, parseISO, startOfMonth, startOfWeek, subWeeks } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../auth/AuthProvider'
import { ExerciseThumb } from '../components/ExerciseMedia'
import { MUSCLE_GROUPS } from '../components/ExercisePicker'
import { Icon } from '../components/Icon'
import { BackButton, Empty, PageHeader } from '../components/Layout'
import { sessionState, StatusBadge } from '../components/SessionCard'
import type { Exercise, Session, SetLog } from '../db/types'
import { toDay } from '../domain/planning'
import { exerciseHistory, formatDuration, personalRecords, sessionDuration, totalVolume, weeklyVolume } from '../domain/stats'
import { useExercise, useExerciseLogs, useExerciseMap, useOwnerLogs, useOwnerSessions } from '../hooks/data'

// Thème monochrome : les deux séries se distinguent par la clarté ET le trait (plein / tirets),
// pas seulement par la couleur.
const SERIES_1 = 'var(--color-series-1)'
const SERIES_2 = 'var(--color-series-2)'
const GRID = 'var(--color-line)'
const MUTED = 'var(--color-soft)'

const fmtKg = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} kg`

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  // « 93,3 kg » → chiffre en grand, unité en petit
  const m = value.match(/^(.*?)\s(kg|min|reps)$/)
  return (
    <div className="min-w-0">
      <p className="font-display leading-none font-semibold whitespace-nowrap">
        <span className="chrome-text text-[24px]">{m ? m[1] : value}</span>
        {m && <span className="ml-1 text-[13px] text-soft">{m[2]}</span>}
      </p>
      <p className="mt-1 text-sm text-soft">{label}</p>
      {sub && <p className="text-sm text-faint">{sub}</p>}
    </div>
  )
}

function ChartTooltip({ active, payload, label, unit = 'kg', labelFmt }: {
  active?: boolean
  payload?: { name: string; value: number; color: string }[]
  label?: string
  unit?: string
  labelFmt: (l: string) => string
}) {
  if (!active || !payload?.length || !label) return null
  return (
    <div className="glass-strong rounded-2xl px-3 py-2 text-sm">
      <p className="mb-1 text-soft">{labelFmt(label)}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-full" style={{ background: p.color }} />
          <span className="text-soft">{p.name}</span>
          <span className="ml-auto pl-3 font-semibold tabular-nums text-ink">
            {p.value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} {unit}
          </span>
        </p>
      ))}
    </div>
  )
}

type ProgressTab = 'graphiques' | 'calendrier' | 'historique' | 'exercices'
const TABS: { id: ProgressTab; label: string }[] = [
  { id: 'graphiques', label: 'Graphiques' },
  { id: 'calendrier', label: 'Calendrier' },
  { id: 'historique', label: 'Historique' },
  { id: 'exercices', label: 'Records' },
]


/** « 1 h 05 » ou « 48 min ». */
function hm(seconds: number) {
  const m = Math.round(seconds / 60)
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`
}

export function Progress() {
  const { activeOwnerId } = useAuth()
  const logs = useOwnerLogs(activeOwnerId)
  const sessions = useOwnerSessions(activeOwnerId)
  const exercises = useExerciseMap()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.find((t) => t.id === params.get('vue'))?.id ?? 'graphiques') as ProgressTab

  const data = useMemo(() => {
    if (!logs || !sessions) return null
    const weekStart = toDay(startOfWeek(new Date(), { weekStartsOn: 1 }))
    const monthStart = toDay(startOfMonth(new Date()))
    const dayOf = (s: Session) => s.scheduled_date ?? s.completed_at?.slice(0, 10) ?? ''
    const done = sessions.filter((s) => s.status === 'done').sort((a, b) => dayOf(b).localeCompare(dayOf(a)))
    const logsBySession = new Map<string, typeof logs>()
    for (const l of logs) logsBySession.set(l.session_id, [...(logsBySession.get(l.session_id) ?? []), l])
    const sessionSeconds = (s: Session) => sessionDuration(s, logsBySession.get(s.id) ?? [])
    const weeks = weeklyVolume(logs)
    const last12 = Array.from({ length: 12 }, (_, i) => toDay(startOfWeek(subWeeks(new Date(), 11 - i), { weekStartsOn: 1 }))).map(
      (week) => weeks.find((w) => w.week === week) ?? { week, volume: 0, sets: 0 },
    )
    const byExercise = new Map<string, typeof logs>()
    for (const l of logs) byExercise.set(l.exercise_id, [...(byExercise.get(l.exercise_id) ?? []), l])
    const perExercise = [...byExercise.entries()]
      .map(([id, ls]) => ({ id, records: personalRecords(ls), last: ls.at(-1)!.done_at, count: ls.length }))
      .sort((a, b) => b.last.localeCompare(a.last))
    // Séances faites regroupées par nom : combien de fois, durée moyenne, dernière fois.
    const types = new Map<string, { title: string; count: number; secs: number[]; volume: number; last: string }>()
    for (const s of done) {
      const t = types.get(s.title) ?? { title: s.title, count: 0, secs: [], volume: 0, last: dayOf(s) }
      t.count++
      const sec = sessionSeconds(s)
      if (sec) t.secs.push(sec)
      t.volume += totalVolume(logsBySession.get(s.id) ?? [])
      if (dayOf(s) > t.last) t.last = dayOf(s)
      types.set(s.title, t)
    }
    const monthDone = done.filter((s) => dayOf(s) >= monthStart)

    // --- Graphiques ---
    const sessionsPerWeek = last12.map((w) => ({
      week: w.week,
      count: done.filter((s) => dayOf(s) >= w.week && dayOf(s) < toDay(addDays(parseISO(w.week), 7))).length,
    }))
    const durations = done
      .filter((s) => sessionSeconds(s))
      .slice(0, 20)
      .reverse()
      .map((s) => ({ day: dayOf(s), title: s.title, minutes: Math.round(sessionSeconds(s)! / 60) }))
    // Séries des 4 dernières semaines par groupe musculaire (muscle principal de l'exercice)
    const since = toDay(subWeeks(new Date(), 4))
    const muscleSets = new Map<string, number>()
    for (const l of logs) {
      if (l.done_at.slice(0, 10) < since) continue
      const ex = exercises.get(l.exercise_id)
      const group = MUSCLE_GROUPS.find((g) => g.muscles.some((m) => ex?.muscles.includes(m)))?.label
      if (group) muscleSets.set(group, (muscleSets.get(group) ?? 0) + 1)
    }
    // Les exercices les plus pratiqués, avec leur 1RM estimé au fil du temps
    const progress = [...byExercise.entries()]
      .filter(([, ls]) => ls.some((l) => l.load_kg && l.reps))
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 4)
      .map(([id, ls]) => ({ id, points: exerciseHistory(ls).filter((h) => h.best1RM > 0) }))
    return {
      sessionsPerWeek,
      durations,
      muscleSets: [...muscleSets.entries()].sort((a, b) => b[1] - a[1]),
      progress,
      monthCount: monthDone.length,
      monthSeconds: monthDone.reduce((n, s) => n + (sessionSeconds(s) ?? 0), 0),
      weekCount: done.filter((s) => dayOf(s) >= weekStart).length,
      last12,
      perExercise,
      done,
      logsBySession,
      types: [...types.values()].sort((a, b) => b.count - a.count),
    }
  }, [logs, sessions, exercises])

  if (!data || !sessions) return <PageHeader title="Suivi" />

  return (
    <>
      <PageHeader title="Suivi" />
      <div className="flex flex-col gap-6 px-4">
        <div className="panel grid grid-cols-3 gap-2 py-4">
          <Tile label={`${data.weekCount > 1 ? 'séances' : 'séance'} cette semaine`} value={String(data.weekCount)} />
          <Tile label={`${data.monthCount > 1 ? 'séances' : 'séance'} ce mois`} value={String(data.monthCount)} />
          <Tile label="d'entraînement ce mois" value={data.monthSeconds ? hm(data.monthSeconds) : '0 min'} />
        </div>

        <div className="glass flex rounded-full p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setParams(t.id === 'graphiques' ? {} : { vue: t.id }, { replace: true })}
              aria-pressed={tab === t.id}
              className={`min-w-0 flex-1 truncate rounded-full px-1 py-1.5 text-[14px] transition ${tab === t.id ? 'chrome font-semibold' : 'text-soft'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'graphiques' && <Charts data={data} exercises={exercises} />}

        {tab === 'calendrier' && <HistoryCalendar sessions={sessions} logsBySession={data.logsBySession} />}

        {tab === 'historique' && (
          <>
            {data.types.length > 0 && (
              <section>
                <h2 className="section">Par type de séance</h2>
                <ul className="panel mt-3">
                  {data.types.map((t) => (
                    <li key={t.title} className="flex items-center gap-3 py-3 hairline">
                      <span className="neon-green flex size-9 shrink-0 items-center justify-center rounded-full font-display text-[15px] font-semibold">{t.count}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{t.title}</p>
                        <p className="text-sm text-soft">
                          {t.count} fois
                          {t.secs.length ? `, ${hm(t.secs.reduce((a, b) => a + b, 0) / t.secs.length)} en moyenne` : ''}
                          {t.volume ? `, ${fmtKg(Math.round(t.volume / t.count))} par séance` : ''}
                        </p>
                      </div>
                      <span className="text-sm text-faint">{format(parseISO(t.last), 'd MMM', { locale: fr })}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <h2 className="section">Séances faites</h2>
              {data.done.length === 0 ? (
                <p className="mt-1 text-soft">Les séances terminées apparaîtront ici, avec tes charges.</p>
              ) : (
                <div className="mt-3 flex flex-col gap-2">
                  {data.done.map((s) => (
                    <SessionHistory key={s.id} session={s} logs={data.logsBySession.get(s.id) ?? []} exercises={exercises} />
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {tab === 'exercices' && (
          <section>
            <h2 className="section">Records par exercice</h2>
            {data.perExercise.length === 0 ? (
              <p className="mt-1 text-soft">Termine une première séance pour voir tes records ici.</p>
            ) : (
              <ul className="panel mt-3">
                {data.perExercise.map((e) => {
                  const ex = exercises.get(e.id)
                  const r = e.records
                  return (
                    <li key={e.id}>
                      <Link to={`/suivi/${encodeURIComponent(e.id)}`} className="flex items-center gap-3 py-2.5 hairline active:opacity-70">
                        <ExerciseThumb exercise={ex} className="size-11" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{ex?.name ?? e.id}</p>
                          <p className="text-sm text-soft">
                            {r.maxLoad ? `Record ${fmtKg(r.maxLoad.value)}` : r.maxDuration ? `Record ${formatDuration(r.maxDuration.value)}` : r.maxReps ? `Record ${r.maxReps.value} reps` : ''}
                            {' · '}
                            {format(parseISO(e.last), 'd MMM', { locale: fr })}
                          </p>
                        </div>
                        <Icon name="right" className="size-4 text-faint" strokeWidth={1.75} />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </>
  )
}

const CHROME_DEFS = (id: string) => (
  <defs>
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#ffffff" />
      <stop offset="0.45" stopColor="#a4a5ac" />
      <stop offset="0.6" stopColor="#ececf0" />
      <stop offset="1" stopColor="#5e5f66" />
    </linearGradient>
  </defs>
)

type ChartData = {
  last12: { week: string; volume: number; sets: number }[]
  sessionsPerWeek: { week: string; count: number }[]
  durations: { day: string; title: string; minutes: number }[]
  muscleSets: [string, number][]
  progress: { id: string; points: { date: string; best1RM: number }[] }[]
}

/** Onglet Graphiques : fréquence, volume, durée, répartition par muscle, progression. */
function Charts({ data, exercises }: { data: ChartData; exercises: Map<string, Exercise> }) {
  const empty = !data.sessionsPerWeek.some((w) => w.count) && !data.last12.some((w) => w.volume)
  if (empty)
    return <p className="panel py-6 text-center text-soft">Valide tes premières séances pour voir tes graphiques ici.</p>
  const weekTick = (w: string) => format(parseISO(w), 'd/M')
  const maxMuscle = Math.max(1, ...data.muscleSets.map(([, n]) => n))
  return (
    <>
      <section className="panel py-4">
        <h2 className="section">Séances par semaine</h2>
        <p className="mb-3 text-sm text-soft">Séances validées, sur les 12 dernières semaines</p>
        <div className="h-40" role="img" aria-label="Graphique du nombre de séances par semaine">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.sessionsPerWeek} margin={{ top: 12, right: 4, left: -24, bottom: 0 }}>
              {CHROME_DEFS('bar-sessions')}
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="week" tickFormatter={weekTick} tick={{ fill: MUTED, fontSize: 11 }} axisLine={false} tickLine={false} interval={1} />
              <YAxis allowDecimals={false} tick={{ fill: MUTED, fontSize: 11 }} axisLine={false} tickLine={false} width={40} />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                content={<ChartTooltip unit="" labelFmt={(w) => `Semaine du ${format(parseISO(w), 'd MMMM', { locale: fr })}`} />}
              />
              <Bar dataKey="count" name="Séances" fill="url(#bar-sessions)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="panel py-4">
              <h2 className="section">Volume par semaine</h2>
              <p className="mb-3 text-sm text-soft">Charge × répétitions, sur les 12 dernières semaines</p>
              <div className="h-48" role="img" aria-label="Graphique du volume par semaine">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.last12} margin={{ top: 16, right: 4, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="bar-chrome" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#ffffff" />
                        <stop offset="0.45" stopColor="#a4a5ac" />
                        <stop offset="0.6" stopColor="#ececf0" />
                        <stop offset="1" stopColor="#5e5f66" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis dataKey="week" tickFormatter={(w: string) => format(parseISO(w), 'd/M')} tick={{ fill: MUTED, fontSize: 11 }} axisLine={false} tickLine={false} interval={1} />
                    <YAxis
                      tick={{ fill: MUTED, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}k` : String(v))}
                      width={40}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                      content={<ChartTooltip labelFmt={(w) => `Semaine du ${format(parseISO(w), 'd MMMM', { locale: fr })}`} />}
                    />
                    <Bar dataKey="volume" name="Volume" fill="url(#bar-chrome)" radius={[6, 6, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>


      {data.durations.length > 1 && (
        <section className="panel py-4">
          <h2 className="section">Durée des séances</h2>
          <p className="mb-3 text-sm text-soft">En minutes, sur tes {data.durations.length} dernières séances chronométrées</p>
          <div className="h-44" role="img" aria-label="Courbe de la durée des séances">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.durations} margin={{ top: 18, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="day" tickFormatter={(d: string) => format(parseISO(d), 'd/M')} tick={{ fill: MUTED, fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={16} />
                <YAxis tick={{ fill: MUTED, fontSize: 11 }} axisLine={false} tickLine={false} width={40} domain={['auto', 'auto']} />
                <Tooltip
                  cursor={{ stroke: MUTED, strokeDasharray: '3 3' }}
                  content={<ChartTooltip unit="min" labelFmt={(d) => format(parseISO(d), 'EEEE d MMMM', { locale: fr })} />}
                />
                <Line type="monotone" dataKey="minutes" name="Durée" stroke={SERIES_1} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: '#000', fill: SERIES_1 }} activeDot={{ r: 6 }}>
                  <LabelList dataKey="minutes" content={lastLabel(data.durations.length)} />
                </Line>
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {data.muscleSets.length > 0 && (
        <section className="panel py-4">
          <h2 className="section">Séries par muscle</h2>
          <p className="mb-3 text-sm text-soft">Séries validées sur les 4 dernières semaines</p>
          <ul className="flex flex-col gap-2.5" aria-label="Séries par groupe musculaire">
            {data.muscleSets.map(([group, n]) => (
              <li key={group} className="grid grid-cols-[5.5rem_1fr_2rem] items-center gap-2 text-[14px]">
                <span className="truncate text-soft">{group}</span>
                <span className="h-3 overflow-hidden rounded-full bg-white/[0.06]">
                  <span className="chrome block h-full rounded-full" style={{ width: `${(n / maxMuscle) * 100}%` }} />
                </span>
                <span className="text-right font-semibold tabular-nums">{n}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.progress.length > 0 && (
        <section>
          <h2 className="section">Progression</h2>
          <p className="text-sm text-soft">1RM estimé de tes exercices les plus faits</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {data.progress.map(({ id, points }) => {
              const first = points[0]?.best1RM ?? 0
              const last = points.at(-1)?.best1RM ?? 0
              const delta = Math.round((last - first) * 10) / 10
              return (
                <Link key={id} to={`/suivi/${encodeURIComponent(id)}`} className="glass-lite flex min-w-0 flex-col rounded-[20px] p-3 active:opacity-70">
                  <p className="truncate text-[14px] font-semibold">{exercises.get(id)?.name ?? id}</p>
                  <p className="mt-1 font-display leading-none font-semibold">
                    <span className="chrome-text text-[22px]">{fmtKg(last).replace(' kg', '')}</span>
                    <span className="ml-1 text-[12px] text-soft">kg</span>
                  </p>
                  <p className={`mt-0.5 text-[12px] ${delta > 0 ? 'glow-green' : 'text-soft'}`}>
                    {points.length > 1 ? `${delta > 0 ? '+' : ''}${fmtKg(delta)} depuis le ${format(parseISO(points[0].date), 'd/M')}` : 'Une seule séance'}
                  </p>
                  <div className="mt-2 h-10" aria-hidden="true">
                    {points.length > 1 && (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={points} margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
                          <YAxis hide domain={['dataMin', 'dataMax']} />
                          <Line type="monotone" dataKey="best1RM" stroke={SERIES_1} strokeWidth={2} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </Link>
              )
            })}
          </div>
        </section>
      )}
    </>
  )
}

/** Une séance faite : date, durée, volume ; dépliée, les charges de chaque exercice. */
function SessionHistory({ session, logs, exercises }: { session: Session; logs: SetLog[]; exercises: Map<string, Exercise> }) {
  const day = session.scheduled_date ?? session.completed_at?.slice(0, 10)
  const secs = sessionDuration(session, logs)
  const volume = totalVolume(logs)
  const byEx = new Map<string, SetLog[]>()
  for (const l of [...logs].sort((a, b) => a.done_at.localeCompare(b.done_at))) byEx.set(l.exercise_id, [...(byEx.get(l.exercise_id) ?? []), l])
  return (
    <details className="group glass-lite rounded-[22px] px-4">
      <summary className="flex cursor-pointer list-none items-center gap-3 py-3">
        <div className="w-11 shrink-0 text-center leading-tight">
          <p className="text-[12px] text-soft">{day ? format(parseISO(day), 'EEE', { locale: fr }) : ''}</p>
          <p className="font-display text-[20px] font-semibold">{day ? format(parseISO(day), 'd') : '–'}</p>
          <p className="text-[12px] text-soft">{day ? format(parseISO(day), 'MMM', { locale: fr }) : ''}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{session.title}</p>
          <p className="text-sm text-soft">
            {[secs ? hm(secs) : null, `${logs.length} série${logs.length > 1 ? 's' : ''}`, volume ? fmtKg(volume) : null].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Icon name="down" className="size-4 text-faint transition-transform group-open:rotate-180" strokeWidth={1.75} />
      </summary>
      <div className="pb-4">
        {byEx.size === 0 && <p className="text-sm text-soft">Aucune charge notée.</p>}
        <ul className="flex flex-col gap-2">
          {[...byEx.entries()].map(([exId, ls]) => (
            <li key={exId} className="text-[15px]">
              <p className="font-medium">{exercises.get(exId)?.name ?? exId}</p>
              <p className="glow-green text-sm">
                {ls
                  .sort((a, b) => a.set_index - b.set_index)
                  .map((l) =>
                    l.duration_s != null && l.reps == null
                      ? formatDuration(l.duration_s)
                      : `${l.load_kg != null ? `${String(l.load_kg).replace('.', ',')} kg × ` : ''}${l.reps ?? 0}`,
                  )
                  .join(', ')}
              </p>
            </li>
          ))}
        </ul>
        <Link to={`/seance/${session.id}`} className="mt-3 inline-block text-[15px] text-soft underline underline-offset-4">
          Ouvrir la séance
        </Link>
      </div>
    </details>
  )
}

/** Calendrier du mois : vert = faite, rouge = pas faite, blanc = prévue. Toucher un jour montre ses séances. */
function HistoryCalendar({ sessions, logsBySession }: { sessions: Session[]; logsBySession: Map<string, SetLog[]> }) {
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [picked, setPicked] = useState(() => toDay(new Date()))
  const today = toDay(new Date())
  const from = startOfWeek(month, { weekStartsOn: 1 })
  const to = endOfWeek(endOfMonth(month), { weekStartsOn: 1 })
  const days: Date[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  const byDay = new Map<string, Session[]>()
  for (const s of sessions) if (s.scheduled_date) byDay.set(s.scheduled_date, [...(byDay.get(s.scheduled_date) ?? []), s])
  const monthSessions = sessions.filter((s) => s.scheduled_date && isSameMonth(parseISO(s.scheduled_date), month))
  const doneCount = monthSessions.filter((s) => s.status === 'done').length
  const missedCount = monthSessions.filter((s) => sessionState(s) === 'missed').length
  const list = byDay.get(picked) ?? []

  return (
    <>
      <section className="panel py-4">
        <div className="flex items-center gap-1">
          <button className="glass flex size-9 items-center justify-center rounded-full" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mois précédent">
            <Icon name="left" className="size-4" strokeWidth={1.75} />
          </button>
          <p className="flex-1 text-center font-display text-lg font-semibold first-letter:uppercase">{format(month, 'MMMM yyyy', { locale: fr })}</p>
          <button className="glass flex size-9 items-center justify-center rounded-full" onClick={() => setMonth(addMonths(month, 1))} aria-label="Mois suivant">
            <Icon name="right" className="size-4" strokeWidth={1.75} />
          </button>
        </div>
        <p className="mt-1 text-center text-sm text-soft">
          {doneCount} faite{doneCount > 1 ? 's' : ''}
          {missedCount ? `, ${missedCount} pas faite${missedCount > 1 ? 's' : ''}` : ''}
        </p>
        <div className="mt-3 mb-1 grid grid-cols-7 text-center text-[13px] text-faint">
          {['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1">
          {days.map((d) => {
            const day = toDay(d)
            const ss = byDay.get(day) ?? []
            return (
              <button
                key={day}
                onClick={() => setPicked(day)}
                aria-label={`Le ${day}, ${ss.length} séance${ss.length > 1 ? 's' : ''}`}
                aria-pressed={picked === day}
                className={`flex min-h-12 flex-col items-center rounded-xl pt-1 ${isSameMonth(d, month) ? '' : 'opacity-30'} ${picked === day ? 'bg-white/10' : ''}`}
              >
                <span className={`flex size-7 items-center justify-center rounded-full text-[15px] ${day === today ? 'chrome font-semibold' : ''}`}>{format(d, 'd')}</span>
                <span className="mt-0.5 flex gap-0.5">
                  {ss.map((s) => {
                    const st = sessionState(s)
                    return <span key={s.id} className={`size-2 rounded-full ${st === 'done' ? 'neon-green' : st === 'missed' ? 'neon-red' : 'neon-white'}`} />
                  })}
                </span>
              </button>
            )
          })}
        </div>
      </section>
      <section>
        <h2 className="section first-letter:uppercase">{format(parseISO(picked), 'EEEE d MMMM', { locale: fr })}</h2>
        {list.length === 0 ? (
          <p className="mt-1 text-soft">Pas de séance ce jour-là.</p>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            {list.map((s) => {
              const ls = logsBySession.get(s.id) ?? []
              const secs = sessionDuration(s, ls)
              return (
                <Link key={s.id} to={`/seance/${s.id}`} className="glass-lite flex items-center gap-3 rounded-[22px] px-4 py-3 active:opacity-70">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <p className="min-w-0 flex-1 truncate font-semibold">{s.title}</p>
                      <StatusBadge session={s} />
                    </div>
                    <p className="text-sm text-soft">
                      {s.status === 'done'
                        ? [secs ? hm(secs) : null, `${ls.length} séries`, totalVolume(ls) ? fmtKg(totalVolume(ls)) : null].filter(Boolean).join(' · ')
                        : 'Prévue'}
                    </p>
                  </div>
                  <Icon name="right" className="size-4 text-faint" strokeWidth={1.75} />
                </Link>
              )
            })}
          </div>
        )}
      </section>
    </>
  )
}

export function ExerciseProgress() {
  const { exerciseId } = useParams()
  const navigate = useNavigate()
  const { activeOwnerId } = useAuth()
  const exercise = useExercise(exerciseId)
  const logs = useExerciseLogs(activeOwnerId, exerciseId)
  const history = useMemo(() => exerciseHistory(logs ?? []), [logs])
  const records = useMemo(() => personalRecords(logs ?? []), [logs])
  const isTime = exercise?.mode === 'time'
  const hasLoad = history.some((h) => h.maxLoad > 0)

  return (
    <>
      <PageHeader title={exercise?.name ?? 'Progression'} back={<BackButton onClick={() => navigate(-1)} />} />
      <div className="flex flex-col gap-9 px-4">
        {!logs?.length ? (
          <Empty icon="chart" title="Aucune série enregistrée">Les résultats apparaîtront ici après ta première séance avec cet exercice.</Empty>
        ) : (
          <>
            <div className="panel grid grid-cols-3 gap-2 py-4">
              {isTime ? (
                <Tile label="durée max" value={records.maxDuration ? formatDuration(records.maxDuration.value) : '–'} />
              ) : (
                <>
                  <Tile label="charge max" value={records.maxLoad ? fmtKg(records.maxLoad.value) : '–'} sub={records.maxLoad ? format(parseISO(records.maxLoad.date), 'd MMM', { locale: fr }) : undefined} />
                  <Tile label="1RM estimé" value={records.best1RM ? fmtKg(records.best1RM.value) : '–'} sub="formule d'Epley" />
                </>
              )}
              <Tile label="reps max" value={records.maxReps ? String(records.maxReps.value) : '–'} />
            </div>

            {!isTime && hasLoad && history.length > 1 && (
              <section className="panel py-4">
                <h2 className="section">Évolution</h2>
                <div className="mt-1 mb-3 flex gap-4 text-sm text-soft">
                  <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 rounded" style={{ background: SERIES_1 }} />1RM estimé</span>
                  <span className="flex items-center gap-1.5"><span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: SERIES_2 }} />Charge max</span>
                </div>
                <div className="h-56" role="img" aria-label="Courbe du 1RM estimé et de la charge max">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={history} margin={{ top: 18, right: 16, left: -12, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke={GRID} />
                      <XAxis dataKey="date" tickFormatter={(d: string) => format(parseISO(d), 'd/M')} tick={{ fill: MUTED, fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={16} />
                      <YAxis tick={{ fill: MUTED, fontSize: 11 }} axisLine={false} tickLine={false} width={40} domain={['auto', 'auto']} />
                      <Tooltip
                        cursor={{ stroke: MUTED, strokeDasharray: '3 3' }}
                        content={<ChartTooltip labelFmt={(d) => format(parseISO(d), 'EEEE d MMMM', { locale: fr })} />}
                      />
                      <Line type="monotone" dataKey="best1RM" name="1RM estimé" stroke={SERIES_1} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: '#000', fill: SERIES_1 }} activeDot={{ r: 6 }}>
                        <LabelList dataKey="best1RM" position="top" fill="var(--color-ink)" fontSize={11} content={lastLabel(history.length)} />
                      </Line>
                      <Line type="monotone" dataKey="maxLoad" name="Charge max" stroke={SERIES_2} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 4, strokeWidth: 2, stroke: '#000', fill: SERIES_2 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}

            <section className="panel py-4">
              <h2 className="section">Historique</h2>
              <table className="mt-2 w-full text-left tabular-nums">
                <thead className="text-sm text-soft [&_th]:font-normal">
                  <tr>
                    <th className="py-1">Date</th>
                    {isTime ? <th className="text-right">Durée max</th> : <><th className="text-right">Charge max</th><th className="text-right">Volume</th></>}
                    <th className="text-right">Séries</th>
                  </tr>
                </thead>
                <tbody>
                  {[...history].reverse().map((h) => (
                    <tr key={h.date} className="border-t border-line">
                      <td className="py-1.5">{format(parseISO(h.date), 'd MMM yy', { locale: fr })}</td>
                      {isTime ? (
                        <td className="text-right">{formatDuration(Math.max(0, ...(logs ?? []).filter((l) => l.done_at.startsWith(h.date)).map((l) => l.duration_s ?? 0)))}</td>
                      ) : (
                        <>
                          <td className="text-right">{h.maxLoad ? fmtKg(h.maxLoad) : `${h.bestReps} reps`}</td>
                          <td className="text-right">{fmtKg(h.volume)}</td>
                        </>
                      )}
                      <td className="text-right">{(logs ?? []).filter((l) => l.done_at.startsWith(h.date)).length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </div>
    </>
  )
}

/** Étiquette directe uniquement sur le dernier point (pas un nombre sur chaque point). */
function lastLabel(count: number) {
  return function Label(props: { x?: unknown; y?: unknown; value?: unknown; index?: number }) {
    if (props.index !== count - 1 || props.value == null) return null
    return (
      <text x={Number(props.x)} y={Number(props.y) - 10} fill="var(--color-ink)" fontSize={12} textAnchor="middle" fontWeight={600}>
        {Number(props.value).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}
      </text>
    )
  }
}
