import { Component, type ReactNode } from 'react'
import { reloadOnce } from '../lib/lazyLoad'

/** Si une page plante, on l'affiche clairement (avec « Recharger ») au lieu d'un écran noir. */
export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    // Fichier introuvable après une mise à jour : un rechargement suffit.
    if (/dynamically imported module|Importing a module script failed|Failed to fetch|Loading chunk/i.test(error.message)) reloadOnce()
  }

  render() {
    if (!this.state.error) return this.props.children
    if (this.props.fallback !== undefined) return this.props.fallback
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center" role="alert">
        <p className="section">Oups, cette page n'a pas pu s'afficher</p>
        <p className="text-soft">Tes données sont enregistrées sur le téléphone. Recharge l'app pour réessayer.</p>
        <button className="btn-primary w-full" onClick={() => location.reload()}>
          Recharger
        </button>
        <button className="btn-quiet" onClick={() => location.assign('/')}>
          Retour au planning
        </button>
        <p className="text-xs break-all text-faint">{this.state.error.message}</p>
      </div>
    )
  }
}
