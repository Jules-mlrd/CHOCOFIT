import { useEffect, useState } from 'react'
import type { Exercise } from '../db/types'
import { Icon } from './Icon'

/**
 * Affiche le clip de l'exercice en boucle. La vidéo est chargée en mémoire (blob)
 * pour qu'elle se lise aussi hors-ligne sur iPhone. Si elle manque, on alterne les images.
 */
export function ExerciseMedia({ exercise, className = '', compact = false }: { exercise: Exercise; className?: string; compact?: boolean }) {
  const ratio = compact ? 'aspect-[16/9]' : 'aspect-[4/3]'
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [frame, setFrame] = useState(0)

  useEffect(() => {
    setSrc(null)
    setFailed(false)
    if (!exercise.video_url) return
    let url: string | null = null
    let cancelled = false
    fetch(exercise.video_url)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.blob()
      })
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setSrc(url)
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [exercise.video_url])

  const useImages = !exercise.video_url || failed
  useEffect(() => {
    if (!useImages || exercise.images.length < 2) return
    const t = setInterval(() => setFrame((f) => (f + 1) % exercise.images.length), 1200)
    return () => clearInterval(t)
  }, [useImages, exercise.images.length])

  return (
    <div className={`relative overflow-hidden rounded-[24px] border border-white/12 bg-white/[0.04] shadow-[0_16px_50px_rgba(0,0,0,0.5)] ${className}`}>
      {!useImages && src ? (
        <video
          key={src}
          src={src}
          className={`${ratio} w-full object-cover grayscale`}
          autoPlay
          loop
          muted
          playsInline
          onError={() => setFailed(true)}
        />
      ) : useImages && exercise.images.length ? (
        <div className={`relative ${ratio} w-full bg-white`}>
          {exercise.images.map((img, i) => (
            <img
              key={img}
              src={img}
              alt=""
              className={`absolute inset-0 size-full object-contain grayscale transition-opacity duration-500 ${i === frame ? 'opacity-100' : 'opacity-0'}`}
            />
          ))}
        </div>
      ) : (
        <div className={`flex ${ratio} w-full items-center justify-center text-faint`}>
          <Icon name="video" className="size-10" />
        </div>
      )}
      {exercise.youtube_url && (
        <a
          href={exercise.youtube_url}
          target="_blank"
          rel="noreferrer"
          className="glass-strong absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold"
        >
          <Icon name="external" className="size-3.5" /> YouTube
        </a>
      )}
    </div>
  )
}

export function ExerciseThumb({ exercise, className = 'size-14' }: { exercise: Exercise | undefined; className?: string }) {
  const img = exercise?.images[0]
  return img ? (
    <img src={img} alt="" loading="lazy" className={`${className} shrink-0 rounded-xl bg-white object-cover grayscale`} />
  ) : (
    <div className={`${className} flex shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.06] text-faint`}>
      <Icon name="dumbbell" />
    </div>
  )
}
