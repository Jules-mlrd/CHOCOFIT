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
  { label: 'Étirements', muscles: [] },
]

/** Filtre par matériel, calqué sur les zones des salles (Basic-Fit, Fitness Park). */
export const GEAR_GROUPS: { label: string; equipment: string[] }[] = [
  { label: 'Machines', equipment: ['machine', 'machine à disques'] },
  { label: 'Poulies', equipment: ['poulie'] },
  { label: 'Smith', equipment: ['smith machine'] },
  { label: 'Poids libres', equipment: ['barre', 'haltères', 'barre EZ', 'kettlebell', 'trap bar'] },
  { label: 'Poids du corps', equipment: ['poids du corps'] },
  { label: 'Fonctionnel', equipment: ['fonctionnel', 'swiss ball', 'médecine-ball', 'rouleau'] },
  { label: 'Cardio', equipment: ['cardio'] },
]

export function matchesGear(e: Exercise, gear: string | null): boolean {
  if (!gear) return true
  const g = GEAR_GROUPS.find((x) => x.label === gear)
  return !!g && g.equipment.includes(e.equipment ?? '')
}

export function matchesGroup(e: Exercise, group: string | null): boolean {
  if (!group) return true
  if (group === 'Étirements') return e.category === 'étirement'
  const g = MUSCLE_GROUPS.find((x) => x.label === group)
  return !!g && e.muscles.some((m) => g.muscles.includes(m))
}

export function normalize(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export function useFilteredExercises(query: string, group: string | null, gear: string | null = null) {
  const exercises = useExercises()
  return useMemo(() => {
    const q = normalize(query.trim())
    return (exercises ?? []).filter(
      (e) =>
        matchesGroup(e, group) &&
        matchesGear(e, gear) &&
        (!q || normalize(e.name).includes(q) || e.muscles.some((m) => normalize(m).includes(q)) || normalize(e.equipment ?? '').includes(q)),
    )
  }, [exercises, query, group, gear])
}

export function ExerciseFilters({
  query,
  setQuery,
  group,
  setGroup,
  gear,
  setGear,
}: {
  query: string
  setQuery: (q: string) => void
  group: string | null
  setGroup: (g: string | null) => void
  gear: string | null
  setGear: (g: string | null) => void
}) {
  return (
    <>
      <div className="relative">
        <Icon name="search" className="absolute top-3 left-3 size-5 text-faint" strokeWidth={1.75} />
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
            aria-pressed={group === g.label}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-[15px] transition ${group === g.label ? 'chrome font-semibold' : 'glass-lite text-ink'}`}
          >
            {g.label}
          </button>
        ))}
      </div>
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1" aria-label="Matériel">
        {GEAR_GROUPS.map((g) => (
          <button
            key={g.label}
            onClick={() => setGear(gear === g.label ? null : g.label)}
            aria-pressed={gear === g.label}
            className={`shrink-0 rounded-full border px-3 py-1 text-[14px] transition ${gear === g.label ? 'border-white/80 bg-white/15 font-semibold text-ink' : 'border-white/12 text-soft'}`}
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
  const [gear, setGear] = useState<string | null>(null)
  const list = useFilteredExercises(query, group, gear)
  return (
    <div>
      <ExerciseFilters query={query} setQuery={setQuery} group={group} setGroup={setGroup} gear={gear} setGear={setGear} />
      <ul className="mt-3">
        {list.map((e) => (
          <li key={e.id}>
            <button className="flex w-full items-center gap-3 py-2.5 text-left hairline active:opacity-70" onClick={() => onPick(e)}>
              <ExerciseThumb exercise={e} className="size-11" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{e.name}</p>
                <p className="truncate text-sm text-soft">{[...e.muscles, e.equipment].filter(Boolean).join(', ')}</p>
              </div>
              <Icon name="plus" className="size-5 text-praline" strokeWidth={1.75} />
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="py-6 text-soft">Aucun exercice ne correspond. Essaie un autre mot ou retire un filtre.</li>}
      </ul>
    </div>
  )
}
