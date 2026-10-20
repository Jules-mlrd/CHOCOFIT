import { useMemo, useState } from 'react'
import type { Exercise } from '../db/types'
import { useExercises } from '../hooks/data'
import { ExerciseThumb } from './ExerciseMedia'
import { Icon } from './Icon'

export const MUSCLE_GROUPS: { label: string; muscles: string[] }[] = [
  { label: 'Jambes', muscles: ['quadriceps', 'ischio-jambiers', 'mollets', 'adducteurs', 'abducteurs'] },
  { label: 'Fessiers', muscles: ['fessiers'] },
  { label: 'Pecs', muscles: ['pectoraux'] },
  { label: 'Dos', muscles: ['dorsaux', 'milieu du dos', 'lombaires', 'trapèzes'] },
  { label: 'Épaules', muscles: ['épaules'] },
  { label: 'Bras', muscles: ['biceps', 'triceps', 'avant-bras'] },
  { label: 'Abdos', muscles: ['abdos'] },
  { label: 'Cardio', muscles: [] },
  { label: 'Étirements', muscles: [] },
]

export function matchesGroup(e: Exercise, group: string | null): boolean {
  if (!group) return true
  if (group === 'Cardio') return e.category === 'cardio' || e.category === 'pliométrie' || ['Rameur', 'Corde à sauter', "Vélo d'appartement", 'Course sur tapis'].includes(e.name)
  if (group === 'Étirements') return e.category === 'étirement'
  const g = MUSCLE_GROUPS.find((x) => x.label === group)
  return !!g && e.muscles.some((m) => g.muscles.includes(m))
}

export function normalize(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function useFilteredExercises(query: string, group: string | null) {
  const exercises = useExercises()
  return useMemo(() => {
    const q = normalize(query.trim())
    return (exercises ?? []).filter(
      (e) =>
        matchesGroup(e, group) &&
        (!q || normalize(e.name).includes(q) || e.muscles.some((m) => normalize(m).includes(q)) || normalize(e.equipment ?? '').includes(q)),
    )
  }, [exercises, query, group])
}

export function ExerciseFilters({
  query,
  setQuery,
  group,
  setGroup,
}: {
  query: string
  setQuery: (q: string) => void
  group: string | null
  setGroup: (g: string | null) => void
}) {
  return (
    <>
      <div className="relative">
        <Icon name="search" className="absolute top-3 left-3 size-5 text-muted" />
        <input
          className="field pl-10"
          placeholder="Rechercher (nom, muscle, matériel)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="search"
        />
      </div>
      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {MUSCLE_GROUPS.map((g) => (
          <button
            key={g.label}
            onClick={() => setGroup(group === g.label ? null : g.label)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${group === g.label ? 'bg-caramel text-cocoa-950' : 'bg-cocoa-700 text-muted'}`}
          >
            {g.label}
          </button>
        ))}
      </div>
    </>
  )
}

/** Liste filtrable d'exercices ; `onPick` reçoit l'exercice choisi. */
export function ExercisePicker({ onPick }: { onPick: (e: Exercise) => void }) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const list = useFilteredExercises(query, group)
  return (
    <div>
      <ExerciseFilters query={query} setQuery={setQuery} group={group} setGroup={setGroup} />
      <ul className="mt-3 flex flex-col gap-1">
        {list.map((e) => (
          <li key={e.id}>
            <button className="flex w-full items-center gap-3 rounded-xl p-2 text-left active:bg-cocoa-700" onClick={() => onPick(e)}>
              <ExerciseThumb exercise={e} className="size-12" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{e.name}</p>
                <p className="truncate text-xs text-muted">{[...e.muscles, e.equipment].filter(Boolean).join(' · ')}</p>
              </div>
              <Icon name="plus" className="size-5 text-caramel" />
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="py-6 text-center text-sm text-muted">Aucun exercice trouvé.</li>}
      </ul>
    </div>
  )
}
