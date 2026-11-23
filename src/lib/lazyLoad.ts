const KEY = 'chocofit.reloadedForChunk'

/**
 * Après une mise à jour, l'app déjà ouverte peut chercher un ancien fichier (morceau chargé à la
 * demande) qui n'existe plus sur le serveur. Dans ce cas on recharge la page une fois pour prendre
 * la nouvelle version, au lieu de planter sur un écran noir.
 */
export function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0)
    if (Date.now() - last < 15_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch {
    /* stockage indisponible : on recharge quand même */
  }
  location.reload()
  return true
}

export function importWithReload<T>(load: () => Promise<T>): () => Promise<T> {
  return () =>
    load().catch((err) => {
      if (reloadOnce()) return new Promise<T>(() => {})
      throw err
    })
}
