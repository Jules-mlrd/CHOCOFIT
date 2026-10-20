import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'

/** Panneau qui monte du bas de l'écran (pour les choix et formulaires courts). */
export function Sheet({
  open,
  onClose,
  title,
  children,
  tall = false,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  tall?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button className="absolute inset-0 bg-black/60" aria-label="Fermer" onClick={onClose} />
      <div
        className={`relative flex flex-col rounded-t-3xl bg-cocoa-800 pb-safe ${tall ? 'h-[88dvh]' : 'max-h-[88dvh]'}`}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="rounded-full bg-cocoa-700 p-2" onClick={onClose} aria-label="Fermer">
            <Icon name="x" className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
