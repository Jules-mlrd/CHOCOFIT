import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { TextField } from '../components/Fields'
import { Icon } from '../components/Icon'
import { PageHeader } from '../components/Layout'
import { OfflineClips } from '../components/OfflineClips'
import { supabase } from '../lib/supabase'
import { syncNow, useSyncStatus } from '../sync/runner'

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
}

export function Profile() {
  const { me, mode, isCoach, people, rename, signOut, setActiveOwnerId } = useAuth()
  const sync = useSyncStatus()
  const navigate = useNavigate()
  const [invite, setInvite] = useState<string | null>(null)
  const [error, setError] = useState('')
  const athletes = people.filter((p) => p.id !== me?.id)

  async function createInvite() {
    setError('')
    if (!supabase) return
    if (!navigator.onLine) return setError('Il faut du réseau pour créer une invitation.')
    const { data, error: err } = await supabase.rpc('create_invite')
    if (err) return setError(err.message)
    setInvite(data as string)
  }

  async function shareInvite(code: string) {
    const text = `Rejoins-moi sur Chocofit : ${location.origin}\nCrée ton compte avec le code d'invitation ${code}`
    if (navigator.share) await navigator.share({ title: 'Chocofit', text }).catch(() => {})
    else await navigator.clipboard?.writeText(text)
  }

  return (
    <>
      <PageHeader title="Profil" />
      <div className="flex flex-col gap-4 px-4">
        <div className="card flex flex-col gap-3">
          <div>
            <label className="label" htmlFor="me-name">Prénom</label>
            <TextField id="me-name" value={me?.display_name ?? ''} onCommit={(v) => v.trim() && rename(v.trim()).catch((e) => setError(String(e.message ?? e)))} />
          </div>
          <p className="text-sm text-muted">
            {isCoach ? 'Rôle : coach' : 'Rôle : athlète'}
            {mode === 'local' && ' · mode local'}
          </p>
        </div>

        {mode === 'local' ? (
          <div className="card border border-caramel/30">
            <p className="font-semibold text-caramel">Mode local</p>
            <p className="mt-1 text-sm text-muted">
              Tes données restent sur ce téléphone uniquement. Pour la synchro entre appareils et le coaching, il faut connecter Supabase (voir le guide
              d'installation).
            </p>
          </div>
        ) : (
          <div className="card">
            <div className="flex items-center justify-between">
              <p className="font-semibold">Synchronisation</p>
              <button className="text-sm font-semibold text-caramel" onClick={() => syncNow()}>
                Synchroniser
              </button>
            </div>
            <p className="mt-1 text-sm text-muted">
              {sync.state === 'offline'
                ? 'Hors-ligne : tout est enregistré sur le téléphone.'
                : sync.state === 'error'
                  ? `Erreur : ${sync.error}`
                  : sync.pending
                    ? `${sync.pending} modif(s) en attente d'envoi`
                    : 'À jour'}
              {sync.lastSyncAt && ` · ${new Date(sync.lastSyncAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`}
            </p>
          </div>
        )}

        <Link to="/programmes" className="card flex items-center gap-3">
          <Icon name="folder" className="size-6 text-caramel" />
          <div className="flex-1">
            <p className="font-semibold">Programmes</p>
            <p className="text-sm text-muted">Regrouper des séances, copier un programme</p>
          </div>
          <Icon name="right" className="size-4 text-muted" />
        </Link>

        {isCoach && mode === 'cloud' && (
          <div className="card flex flex-col gap-3">
            <p className="font-semibold">Mes athlètes</p>
            {athletes.length === 0 && <p className="text-sm text-muted">Personne pour l'instant. Crée une invitation pour ajouter quelqu'un.</p>}
            {athletes.map((a) => (
              <button
                key={a.id}
                className="flex items-center gap-3 rounded-xl bg-cocoa-700 p-3 text-left"
                onClick={() => {
                  setActiveOwnerId(a.id)
                  navigate('/planning')
                }}
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-caramel font-bold text-cocoa-950">{a.display_name.slice(0, 1).toUpperCase()}</span>
                <span className="flex-1 font-semibold">{a.display_name}</span>
                <span className="text-sm text-muted">Planning</span>
                <Icon name="right" className="size-4 text-muted" />
              </button>
            ))}
            {invite ? (
              <div className="rounded-xl bg-cocoa-950 p-4 text-center">
                <p className="text-xs text-muted">Code d'invitation (usage unique)</p>
                <p className="my-2 font-mono text-3xl font-bold tracking-[0.3em] text-caramel">{invite}</p>
                <button className="btn-ghost w-full" onClick={() => shareInvite(invite)}>
                  <Icon name="share" /> Partager
                </button>
              </div>
            ) : (
              <button className="btn-ghost" onClick={createInvite}>
                <Icon name="plus" /> Inviter un athlète
              </button>
            )}
          </div>
        )}

        <OfflineClips />

        {!isStandalone() && (
          <div className="card">
            <p className="font-semibold">Installer sur l'iPhone</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
              <li>Ouvre cette page dans Safari.</li>
              <li>Touche le bouton Partager (carré avec une flèche).</li>
              <li>Choisis « Sur l'écran d'accueil », puis « Ajouter ».</li>
            </ol>
          </div>
        )}

        {error && <p className="text-sm text-berry">{error}</p>}

        {mode === 'cloud' && (
          <button
            className="btn-danger"
            onClick={async () => {
              const warn = sync.pending > 0 ? `\n\n⚠️ ${sync.pending} modif(s) pas encore envoyée(s) seront perdues.` : ''
              if (confirm(`Se déconnecter ?${warn}`)) await signOut()
            }}
          >
            Se déconnecter
          </button>
        )}
        <p className="pb-4 text-center text-xs text-muted">Chocofit v{__APP_VERSION__}</p>
      </div>
    </>
  )
}
