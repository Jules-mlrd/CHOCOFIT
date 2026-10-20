import { useState, type ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { usePrefetchUpcomingClips } from '../hooks/usePrefetchUpcoming'
import { syncNow, useSyncStatus } from '../sync/runner'
import { Icon, type IconName } from './Icon'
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
      <main className="flex-1 pb-28">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-cocoa-700 bg-cocoa-900/95 backdrop-blur pb-safe">
        <div className="mx-auto grid max-w-xl grid-cols-5">
          {TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 pt-2.5 pb-1 text-[11px] font-medium ${isActive ? 'text-caramel' : 'text-muted'}`
              }
            >
              <Icon name={t.icon} className="size-6" />
              {t.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}

/** En-tête de page : titre, sélecteur d'athlète (coach) et état de la synchro. */
export function PageHeader({ title, right, back }: { title: string; right?: ReactNode; back?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 bg-cocoa-900/95 px-4 pb-3 backdrop-blur pt-safe">
      <div className="flex items-center gap-2">
        {back}
        <h1 className="min-w-0 flex-1 truncate text-2xl font-extrabold tracking-tight">{title}</h1>
        {right}
        <SyncDot />
      </div>
      <PersonSwitcher />
    </header>
  )
}

function PersonSwitcher() {
  const { people, activeOwnerId, setActiveOwnerId, me } = useAuth()
  if (people.length < 2) return null
  return (
    <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-0.5" aria-label="Athlète affiché">
      {people.map((p) => (
        <button
          key={p.id}
          onClick={() => setActiveOwnerId(p.id)}
          className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${
            p.id === activeOwnerId ? 'bg-caramel text-cocoa-950' : 'bg-cocoa-800 text-muted'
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
    s.state === 'error' ? 'bg-berry' : s.state === 'offline' ? 'bg-muted' : s.pending > 0 || s.state === 'syncing' ? 'bg-caramel' : 'bg-mint'
  const label =
    s.state === 'offline'
      ? 'Hors-ligne'
      : s.state === 'error'
        ? 'Erreur de synchro'
        : s.state === 'syncing'
          ? 'Synchronisation…'
          : s.pending > 0
            ? `${s.pending} modif(s) à envoyer`
            : 'Synchronisé'
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-full bg-cocoa-800 px-2.5 py-1.5" aria-label={label}>
        {s.state === 'offline' ? <Icon name="cloudOff" className="size-4 text-muted" /> : <span className={`size-2.5 rounded-full ${color} ${s.state === 'syncing' ? 'animate-pulse' : ''}`} />}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Synchronisation">
        <p className="font-semibold">{label}</p>
        {s.pending > 0 && <p className="mt-1 text-sm text-muted">Les modifs sont enregistrées sur ton téléphone et partiront dès que le réseau revient.</p>}
        {s.error && <p className="mt-2 text-sm text-berry">{s.error}</p>}
        {s.lastSyncAt && <p className="mt-2 text-sm text-muted">Dernière synchro : {new Date(s.lastSyncAt).toLocaleString('fr-FR')}</p>}
        <button className="btn-primary mt-4 w-full" onClick={() => syncNow()}>
          <Icon name="refresh" /> Synchroniser maintenant
        </button>
      </Sheet>
    </>
  )
}

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="-ml-2 rounded-full p-2 text-muted" aria-label="Retour">
      <Icon name="left" className="size-6" />
    </button>
  )
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="rounded-full bg-cocoa-800 p-4 text-caramel">
        <Icon name={icon} className="size-8" />
      </div>
      <p className="text-lg font-bold">{title}</p>
      {children && <div className="text-sm text-muted">{children}</div>}
    </div>
  )
}
