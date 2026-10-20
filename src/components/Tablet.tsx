/**
 * La « tablette » : un carré de chocolat par série, rempli quand la série est faite.
 * Les groupes (un par exercice) sont séparés par un espace un peu plus large,
 * comme les rainures d'une tablette.
 */
export function Tablet({
  groups,
  size = 10,
  label,
  current,
  missed = false,
}: {
  groups: { total: number; done: number }[]
  size?: number
  label?: string
  /** Groupe en cours (souligné), pendant la séance. */
  current?: number
  /** Séance terminée, sautée ou passée : les séries non faites passent en rouge. */
  missed?: boolean
}) {
  const total = groups.reduce((n, g) => n + g.total, 0)
  const done = groups.reduce((n, g) => n + Math.min(g.done, g.total), 0)
  if (!total) return null
  return (
    <div
      className="flex flex-wrap items-center"
      style={{ gap: Math.max(4, size * 0.6) }}
      role="img"
      aria-label={label ?? `${done} série${done > 1 ? 's' : ''} faite${done > 1 ? 's' : ''} sur ${total}`}
    >
      {groups.map((g, gi) => (
        <div
          key={gi}
          className={`flex border-b-2 pb-1 ${gi === current ? 'border-white/70' : 'border-transparent'}`}
          style={{ gap: Math.max(2, size * 0.25), paddingBottom: current === undefined ? 0 : undefined, borderBottomWidth: current === undefined ? 0 : undefined }}
        >
          {Array.from({ length: g.total }, (_, i) => (
            <span
              key={i}
              className={`block transition-all duration-300 ${i < g.done ? 'neon-green' : missed ? 'neon-red' : 'neon-white'}`}
              style={{ width: size, height: size, borderRadius: Math.max(2, size * 0.18) }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
