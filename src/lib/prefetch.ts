import { CLIPS_CACHE } from './clipsCache'

/** Clips d'exercices fournis avec l'app (les vidéos perso passent par un autre cache). */
export function isBundledClip(url: string | null | undefined): url is string {
  return !!url && url.startsWith('/media/exercises/') && url.endsWith('.mp4')
}

/**
 * Télécharge les clips absents du cache pour qu'ils soient disponibles hors-ligne.
 * Renvoie le nombre de clips disponibles à la fin.
 */
export async function prefetchClips(urls: string[], onProgress?: (done: number, total: number) => void): Promise<number> {
  if (!('caches' in window)) return 0
  const unique = [...new Set(urls.filter(isBundledClip))]
  const cache = await caches.open(CLIPS_CACHE)
  let done = 0
  for (const url of unique) {
    try {
      if (!(await cache.match(url))) {
        if (!navigator.onLine) break
        const res = await fetch(url)
        if (res.ok) await cache.put(url, res)
      }
      done++
    } catch {
      /* réseau coupé : on réessaiera plus tard */
    }
    onProgress?.(done, unique.length)
  }
  return done
}

export async function countCachedClips(urls: string[]): Promise<number> {
  if (!('caches' in window)) return 0
  const cache = await caches.open(CLIPS_CACHE)
  let n = 0
  for (const url of new Set(urls.filter(isBundledClip))) if (await cache.match(url)) n++
  return n
}
