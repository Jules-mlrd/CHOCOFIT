import { format, parseISO, startOfMonth, startOfWeek, subWeeks } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useAuth } from '../auth/AuthProvider'
import { ExerciseThumb } from '../components/ExerciseMedia'
import { Icon } from '../components/Icon'
import { BackButton, Empty, PageHeader } from '../components/Layout'
import { SessionCard } from '../components/SessionCard'
import { toDay } from '../domain/planning'
import { exerciseHistory, formatDuration, personalRecords, weeklyVolume } from '../domain/stats'
import { useExercise, useExerciseLogs, useExerciseMap, useOwnerLogs, useOwnerSessions } from '../hooks/data'

// Thème monochrome : les deux séries se distinguent par la clarté ET le trait (plein / tirets),
// pas seulement par la couleur.
const SERIES_1 = 'var(--color-series-1)'
const SERIES_2 = 'var(--color-series-2)'
const GRID = 'var(--color-line)'
const MUTED = 'var(--color-soft)'

const fmtKg = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} kg`

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <p className="chrome-text font-display text-[26px] leading-none font-semibold whitespace-nowrap">{value}</p>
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

export function Progress() {
  const { activeOwnerId } = useAuth()
  const logs = useOwnerLogs(activeOwnerId)
  const sessions = useOwnerSessions(activeOwnerId)
  const exercises = useExerciseMap()

  const data = useMemo(() => {
    if (!logs || !sessions) return null
    const weekStart = toDay(startOfWeek(new Date(), { weekStartsOn: 1 }))
    const monthStart = toDay(startOfMonth(new Date()))
    const done = sessions.filter((s) => s.status === 'done').sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
    const weeks = weeklyVolume(logs)
    // 12 dernières semaines, y compris celles sans entraînement.
    const last12 = Array.from({ length: 12 }, (_, i) => toDay(startOfWeek(subWeeks(new Date(), 11 - i), { weekStartsOn: 1 }))).map(
      (week) => weeks.find((w) => w.week === week) ?? { week, volume: 0, sets: 0 },
    )
    const thisWeek = last12.at(-1)!
    const byExercise = new Map<string, typeof logs>()
    for (const l of logs) byExercise.set(l.exercise_id, [...(byExercise.get(l.exercise_id) ?? []), l])
    const perExercise = [...byExercise.entries()]
      .map(([id, ls]) => ({ id, records: personalRecords(ls), last: ls.at(-1)!.done_at, count: ls.length }))
      .sort((a, b) => b.last.localeCompare(a.last))
    return {
      monthCount: done.filter((s) => (s.scheduled_date ?? s.completed_at ?? '') >= monthStart).length,
      weekCount: done.filter((s) => (s.scheduled_date ?? s.completed_at ?? '') >= weekStart).length,
      thisWeek,
      last12,
      perExercise,
      recent: done.slice(0, 5),
    }
  }, [logs, sessions])

  if (!data) return <PageHeader title="Suivi" />

  return (
    <>
      <PageHeader title="Suivi" />
      <div className="flex flex-col gap-9 px-4">
        <div className="panel grid grid-cols-3 gap-2 py-4">
          <Tile label="séances cette semaine" value={String(data.weekCount)} />
          <Tile label="séances ce mois" value={String(data.monthCount)} />
          <Tile label="séries cette semaine" value={String(data.thisWeek.sets)} />
        </div>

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
                <XAxis
                  dataKey="week"
                  tickFormatter={(w: string) => format(parseISO(w), 'd/M')}
                  tick={{ fill: MUTED, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval={1}
                />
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
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-soft">Voir en tableau</summary>
            <table className="mt-2 w-full text-left tabular-nums">
              <thead className="text-soft">
                <tr><th className="font-normal">Semaine</th><th className="text-right">Séries</th><th className="text-right">Volume</th></tr>
              </thead>
              <tbody>
                {data.last12.map((w) => (
                  <tr key={w.week}><td>{format(parseISO(w.week), 'd MMM', { locale: fr })}</td><td className="text-right">{w.sets}</td><td className="text-right">{fmtKg(w.volume)}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>

        <section>
          <h2 className="section">Par exercice</h2>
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

        {data.recent.length > 0 && (
          <section>
            <h2 className="section">Dernières séances</h2>
            <div className="panel mt-3">
              {data.recent.map((s) => (
                <SessionCard key={s.id} session={s} />
              ))}
            </div>
          </section>
        )}
      </div>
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
