import { useEffect, useState } from 'react'
import { useExercises } from '../hooks/data'
import { countCachedClips, exerciseMedia, isBundledClip, prefetchClips } from '../lib/prefetch'
import { Icon } from './Icon'

/** Carte « Vidéos hors-ligne » : combien de clips sont sur le téléphone, et bouton pour tout télécharger. */
export function OfflineClips() {
  const exercises = useExercises()
  const urls = (exercises ?? []).map((e) => e.video_url).filter(isBundledClip)
  const [cached, setCached] = useState<number | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const key = urls.length

  useEffect(() => {
    if (key) countCachedClips(urls).then(setCached)
  }, [key])

  async function downloadAll() {
    const all = (exercises ?? []).flatMap(exerciseMedia)
    setProgress({ done: 0, total: all.length })
    await prefetchClips(all, (done, total) => setProgress({ done, total }))
    setCached(await countCachedClips(urls))
    setProgress(null)
  }

  return (
    <div className="card">
      <p className="font-semibold">Vidéos hors-ligne</p>
      <p className="mt-1 text-sm text-muted">
        {cached == null ? '…' : `${cached} / ${urls.length} clips sur ce téléphone.`} Les clips de tes séances à venir se téléchargent tout seuls.
      </p>
      {progress ? (
        <div className="mt-3">
          <div className="h-2 overflow-hidden rounded-full bg-cocoa-950">
            <div className="h-full bg-caramel transition-all" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">
            {progress.done} / {progress.total}
          </p>
        </div>
      ) : (
        cached != null &&
        cached < urls.length && (
          <button className="btn-ghost mt-3 w-full" onClick={downloadAll}>
            <Icon name="down" /> Tout télécharger (~65 Mo, en Wi-Fi de préférence)
          </button>
        )
      )}
    </div>
  )
}
