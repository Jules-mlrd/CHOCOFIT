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
      <PageHeader title="Profil" subtitle={`${me?.display_name ?? ''}, ${isCoach ? 'coach' : 'athlète'}${mode === 'local' ? ', mode local' : ''}`} />
      <div className="flex flex-col gap-9 px-4">
        <div>
          <label className="label" htmlFor="me-name">Prénom</label>
          <TextField id="me-name" value={me?.display_name ?? ''} onCommit={(v) => v.trim() && rename(v.trim()).catch((e) => setError(String(e.message ?? e)))} />
        </div>

        {mode === 'local' ? (
          <div className="panel py-4">
            <p className="font-semibold">Mode local</p>
            <p className="mt-1 text-soft">
              Tes données restent sur ce téléphone. Pour la synchro entre appareils et le coaching, il faut relier Supabase (voir le guide d'installation).
            </p>
          </div>
        ) : (
          <div className="panel py-4">
            <div className="flex items-baseline justify-between">
              <p className="section">Synchronisation</p>
              <button className="text-[15px] text-soft underline-offset-4 active:underline" onClick={() => syncNow()}>
                Synchroniser
              </button>
            </div>
            <p className="mt-1 text-soft">
              {sync.state === 'offline'
                ? 'Hors-ligne. Tout est enregistré sur le téléphone.'
                : sync.state === 'error'
                  ? `Erreur : ${sync.error}`
                  : sync.pending
                    ? `${sync.pending} modif${sync.pending > 1 ? 's' : ''} en attente d'envoi`
                    : 'À jour'}
              {sync.lastSyncAt && `, dernière synchro à ${new Date(sync.lastSyncAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`}
            </p>
          </div>
        )}

        <Link to="/programmes" className="panel flex items-center gap-3 py-4">
          <div className="flex-1">
            <p className="section">Programmes</p>
            <p className="text-soft">Regrouper des séances, copier un programme</p>
          </div>
          <Icon name="right" className="size-5 text-faint" strokeWidth={1.75} />
        </Link>

        {isCoach && mode === 'cloud' && (
          <div className="panel py-4">
            <p className="section">Mes athlètes</p>
            {athletes.length === 0 && <p className="mt-1 text-soft">Personne pour l'instant. Invite un athlète avec un code.</p>}
            <div className="mt-1">
              {athletes.map((a) => (
                <button
                  key={a.id}
                  className="flex w-full items-center gap-3 py-3 text-left hairline"
                  onClick={() => {
                    setActiveOwnerId(a.id)
                    navigate('/planning')
                  }}
                >
                  <span className="chrome flex size-9 items-center justify-center rounded-full font-display text-lg font-semibold">
                    {a.display_name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="flex-1 font-semibold">{a.display_name}</span>
                  <span className="text-soft">Voir son planning</span>
                  <Icon name="right" className="size-4 text-faint" strokeWidth={1.75} />
                </button>
              ))}
            </div>
            {invite ? (
              <div className="mt-4">
                <p className="text-soft">Code d'invitation, valable une fois</p>
                <p className="chrome-text mt-1 font-display text-[44px] leading-none font-semibold tracking-[0.12em]">{invite}</p>
                <button className="btn-ghost mt-3" onClick={() => shareInvite(invite)}>
                  Partager le code
                </button>
              </div>
            ) : (
              <button className="btn-ghost mt-4" onClick={createInvite}>
                Inviter un athlète
              </button>
            )}
          </div>
        )}

        <OfflineClips />

        {!isStandalone() && (
          <div className="panel py-4">
            <p className="section">Installer sur l'iPhone</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-soft">
              <li>Ouvre cette page dans Safari.</li>
              <li>Touche le bouton Partager (carré avec une flèche).</li>
              <li>Choisis « Sur l'écran d'accueil », puis « Ajouter ».</li>
            </ol>
          </div>
        )}

        {error && <p className="text-raspberry">{error}</p>}

        {mode === 'cloud' && (
          <button
            className="btn-danger self-start px-0"
            onClick={async () => {
              const warn = sync.pending > 0 ? `\n\n⚠️ ${sync.pending} modif(s) pas encore envoyée(s) seront perdues.` : ''
              if (confirm(`Se déconnecter ?${warn}`)) await signOut()
            }}
          >
            Se déconnecter
          </button>
        )}
        <p className="pb-4 text-sm text-faint">Chocofit {__APP_VERSION__}</p>
      </div>
    </>
  )
}
