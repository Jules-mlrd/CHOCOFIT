import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { LiquidLogo } from '../components/LiquidLazy'
import { supabase } from '../lib/supabase'

const PENDING_KEY = 'chocofit.pendingJoin'

function Logo() {
  return (
    <div className="mb-8 flex flex-col items-center gap-2">
      <LiquidLogo size={168} />
      <h1 className="title chrome-text text-[34px]">Chocofit</h1>
    </div>
  )
}

export function Login() {
  const [tab, setTab] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'error' | 'info'; text: string } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setMsg(null)
    try {
      if (tab === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else {
        localStorage.setItem(PENDING_KEY, JSON.stringify({ name, code }))
        const { data, error } = await supabase.auth.signUp({ email, password })
        if (error) throw error
        if (!data.session) {
          setMsg({ kind: 'info', text: 'Compte créé. Confirme ton adresse via le mail reçu, puis connecte-toi.' })
          setTab('in')
        }
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err)
      setMsg({ kind: 'error', text: text === 'Invalid login credentials' ? 'Email ou mot de passe incorrect.' : text })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-5 py-10 pt-safe">
      <div className="ambient" aria-hidden="true" />
      <Logo />
      <div className="glass mb-5 flex rounded-full p-1">
        {(['in', 'up'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={`flex-1 rounded-full py-2 text-[15px] transition ${tab === t ? 'chrome font-semibold' : 'text-soft'}`}
          >
            {t === 'in' ? 'Se connecter' : 'Créer un compte'}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="glass flex flex-col gap-4 rounded-[30px] p-5">
        {tab === 'up' && (
          <>
            <div>
              <label className="label" htmlFor="name">Prénom</label>
              <input id="name" className="field" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="given-name" />
            </div>
            <div>
              <label className="label" htmlFor="code">Code d'invitation</label>
              <input
                id="code"
                className="field font-display text-xl tracking-[0.12em] uppercase"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Vide pour le tout premier compte (coach)"
                autoCapitalize="characters"
              />
            </div>
          </>
        )}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="password">Mot de passe</label>
          <input
            id="password"
            type="password"
            className="field"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete={tab === 'in' ? 'current-password' : 'new-password'}
          />
        </div>
        {msg && <p className={msg.kind === 'error' ? 'text-raspberry' : 'text-pistachio'}>{msg.text}</p>}
        <button className="btn-primary mt-2" disabled={busy}>
          {busy ? '…' : tab === 'in' ? 'Se connecter' : 'Créer mon compte'}
        </button>
      </form>
    </div>
  )
}

/** Dernière étape après la connexion : rattacher le compte (coach ou code d'invitation). */
export function Join() {
  const { join, signOut } = useAuth()
  const pending = (() => {
    try {
      return JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null') as { name: string; code: string } | null
    } catch {
      return null
    }
  })()
  const [name, setName] = useState(pending?.name ?? '')
  const [code, setCode] = useState(pending?.code ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await join(name, code)
      localStorage.removeItem(PENDING_KEY)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-5 py-10 pt-safe">
      <div className="ambient" aria-hidden="true" />
      <Logo />
      <p className="mb-6 text-center text-soft">Dernière étape : ton prénom et le code d'invitation donné par ton coach.</p>
      <form onSubmit={submit} className="glass flex flex-col gap-4 rounded-[30px] p-5">
        <div>
          <label className="label" htmlFor="jname">Prénom</label>
          <input id="jname" className="field" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="jcode">Code d'invitation</label>
          <input
            id="jcode"
            className="field font-display text-xl tracking-[0.12em] uppercase"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Vide si tu es le coach"
          />
        </div>
        {error && <p className="text-raspberry">{error}</p>}
        <button className="btn-primary" disabled={busy}>Continuer</button>
        <button type="button" className="btn-ghost" onClick={() => signOut()}>Se déconnecter</button>
      </form>
    </div>
  )
}
