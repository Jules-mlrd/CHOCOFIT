import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { usePrefetchUpcomingClips } from '../hooks/usePrefetchUpcoming'
import { syncNow, useSyncStatus } from '../sync/runner'
import { Icon, type IconName } from './Icon'
import { LiquidBackdrop } from './LiquidLazy'
import { Sheet } from './Sheet'

const TABS: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: "Aujourd'hui", icon: 'home' },
  { to: '/planning', label: 'Planning', icon: 'calendar' },
  { to: '/exercices', label: 'Exercices', icon: 'dumbbell' },
  { to: '/suivi', label: 'Suivi', icon: 'chart' },
  { to: '/profil', label: 'Profil', icon: 'user' },
]

export function Layout() {
  const { me } = useAuth()
  usePrefetchUpcomingClips(me?.id ?? '')
  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col">
      <div className="ambient" aria-hidden="true" />
      <main className="relative flex-1 pb-32">
        <Outlet />
      </main>
      {/* Barre d'onglets : une capsule de verre flottante, l'onglet actif en chrome */}
      <nav className="fixed inset-x-0 bottom-0 z-40 px-3 pb-safe">
        <div className="glass mx-auto mb-1 grid max-w-md grid-cols-5 gap-1 rounded-full p-1.5">
          {TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === '/'}
              aria-label={t.label}
              className={({ isActive }) =>
                `relative isolate flex flex-col items-center gap-0.5 overflow-hidden rounded-full py-1.5 text-[10px] transition ${isActive ? 'font-semibold text-black [text-shadow:0_0_6px_rgba(255,255,255,0.9)] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_6px_24px_rgba(255,255,255,0.15)]' : 'text-soft'}`
              }
            >
              {({ isActive }) => (
                <>
                  {/* L'onglet actif : une goutte de métal liquide */}
                  {isActive && <LiquidBackdrop tone="light" speed={0.5} maxPixels={40_000} className="absolute inset-0 -z-10 h-full w-full" />}
                  <Icon name={t.icon} className="size-[22px]" strokeWidth={1.75} />
                  {t.label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

/**
 * En-tête de page : une fine barre d'outils (retour, actions, synchro) qui reste en haut,
 * puis le titre en grand qui défile avec la page.
 */
export function PageHeader({ title, right, back, subtitle }: { title: string; right?: ReactNode; back?: ReactNode; subtitle?: ReactNode }) {
  return (
    <>
      <HeaderGlow />
      <div className="sticky top-0 z-30 px-4 pb-3 pt-safe">
        <TopFade />
        <div className="flex min-h-11 items-center gap-1">
          {back}
          <div className="flex-1" />
          {right}
          <SyncDot />
        </div>
      </div>
      <header className="px-4 pb-4">
        <h1 className="title chrome-text">{title}</h1>
        {subtitle && <div className="mt-1.5 text-soft">{subtitle}</div>}
        <PersonSwitcher />
      </header>
    </>
  )
}

/** Vrai dès que la page a défilé un peu. */
export function useScrolled(threshold = 8) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > threshold)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [threshold])
  return scrolled
}

/**
 * Fond de la barre du haut : invisible en haut de page, puis un dégradé noir (sans flou ni bordure)
 * quand on défile, pour que le texte ne passe pas sous l'heure et la batterie.
 */
export function TopFade({ solid = 0.55 }: { solid?: number }) {
  const scrolled = useScrolled()
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 -z-10 transition-opacity duration-300 ${scrolled ? 'opacity-100' : 'opacity-0'}`}
      style={{ background: `linear-gradient(to bottom, #000 0%, #000 ${solid * 100}%, transparent 100%)` }}
    />
  )
}

/** Bandeau de chrome liquide en haut de chaque page, qui se fond dans le noir. */
export function HeaderGlow({ className = 'h-72' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-0 -z-1 overflow-hidden [mask-image:linear-gradient(to_bottom,black_25%,transparent)] ${className}`}
    >
      <LiquidBackdrop speed={0.3} maxPixels={160_000} className="h-full w-full" />
      <div className="absolute inset-0 bg-black/40" />
    </div>
  )
}

function PersonSwitcher() {
  const { people, activeOwnerId, setActiveOwnerId, me } = useAuth()
  if (people.length < 2) return null
  return (
    <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4" aria-label="Athlète affiché">
      {people.map((p) => (
        <button
          key={p.id}
          onClick={() => setActiveOwnerId(p.id)}
          aria-pressed={p.id === activeOwnerId}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-[15px] ${
            p.id === activeOwnerId ? 'chrome font-semibold' : 'glass text-soft'
          }`}
        >
          {p.id === me?.id ? 'Moi' : p.display_name}
        </button>
      ))}
    </div>
  )
}

function SyncDot() {
  const s = useSyncStatus()
  const [open, setOpen] = useState(false)
  const { mode } = useAuth()
  if (mode === 'local') return null
  const color =
    s.state === 'error' ? 'bg-neon-red text-neon-red' : s.state === 'offline' ? 'bg-faint' : s.pending > 0 || s.state === 'syncing' ? 'bg-white text-white' : 'bg-neon-green text-neon-green'
  const label =
    s.state === 'offline'
      ? 'Hors-ligne'
      : s.state === 'error'
        ? 'Erreur de synchro'
        : s.state === 'syncing'
          ? 'Synchronisation…'
          : s.pending > 0
            ? `${s.pending} modif${s.pending > 1 ? 's' : ''} à envoyer`
            : 'Synchronisé'
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex size-10 items-center justify-center" aria-label={label}>
        {s.state === 'offline' ? (
          <Icon name="cloudOff" className="size-[18px] text-faint" />
        ) : (
          <span className={`size-2 rounded-full ${color} shadow-[0_0_10px_currentColor] ${s.state === 'syncing' ? 'animate-pulse' : ''}`} />
        )}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Synchronisation">
        <p className="font-semibold">{label}</p>
        {s.pending > 0 && <p className="mt-1 text-soft">Tes modifs sont enregistrées sur le téléphone. Elles partiront dès que le réseau revient.</p>}
        {s.error && <p className="mt-2 text-raspberry">{s.error}</p>}
        {s.lastSyncAt && <p className="mt-2 text-sm text-soft">Dernière synchro le {new Date(s.lastSyncAt).toLocaleString('fr-FR')}</p>}
        <button className="btn-primary mt-5 w-full" onClick={() => syncNow()}>
          Synchroniser maintenant
        </button>
      </Sheet>
    </>
  )
}

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="glass -ml-1 flex size-10 items-center justify-center rounded-full text-ink" aria-label="Retour">
      <Icon name="left" className="size-5" strokeWidth={1.75} />
    </button>
  )
}

export function IconButton({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="glass flex size-10 items-center justify-center rounded-full text-ink" aria-label={label}>
      <Icon name={icon} className="size-5" strokeWidth={1.75} />
    </button>
  )
}

export function Empty({ title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="panel py-8 text-center">
      <p className="section">{title}</p>
      {children && <div className="mt-1 text-soft">{children}</div>}
    </div>
  )
}
