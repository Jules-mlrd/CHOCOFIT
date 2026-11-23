import { LiquidMetal } from '@paper-design/shaders-react'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

/** Coupe l'animation si l'utilisateur a demandé moins de mouvement. */
function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!m) return
    const on = () => setReduced(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return reduced
}

/** Le WebGL peut manquer (vieux appareil, mode économie) : on garde alors un dégradé chromé. */
function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}
const WEBGL = typeof document !== 'undefined' && hasWebGL()

/**
 * Libère vraiment la mémoire graphique quand l'effet disparaît : le moteur supprime le canvas
 * sans fermer son contexte WebGL, et l'iPhone finit par saturer (écran noir).
 */
function ReleaseGL({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const canvas = ref.current?.querySelector('canvas')
    return () => {
      if (!canvas) return
      // Après le nettoyage du moteur, qui utilise encore le contexte
      setTimeout(() => {
        const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null
        gl?.getExtension('WEBGL_lose_context')?.loseContext()
      }, 0)
    }
  }, [])
  return (
    <span ref={ref} className="contents">
      {children}
    </span>
  )
}

/**
 * Le logo Chocofit en chrome liquide (shader LiquidMetal de Paper, comme paper-design/liquid-logo).
 */
export function LiquidLogo({ size = 160, className = '' }: { size?: number; className?: string }) {
  const reduced = useReducedMotion()
  if (!WEBGL) {
    return <img src="/brand/mark.svg" alt="" width={size} height={size} className={className} style={{ filter: 'drop-shadow(0 0 12px rgba(255,255,255,0.3))' }} />
  }
  return (
    <ReleaseGL>
    <LiquidMetal
      className={className}
      style={{ width: size, height: size }}
      image="/brand/mark.svg"
      colorBack="#00000000"
      colorTint="#ffffff"
      repetition={2}
      softness={0.1}
      shiftRed={0.3}
      shiftBlue={0.3}
      distortion={0.07}
      contour={0.4}
      angle={70}
      speed={reduced ? 0 : 1}
      scale={0.85}
      fit="contain"
      maxPixelCount={size * size * 4}
    />
    </ReleaseGL>
  )
}

/**
 * Fond de chrome liquide qui ondule, à poser derrière du verre.
 * La résolution est plafonnée pour ménager la batterie de l'iPhone.
 */
export function LiquidBackdrop({
  className = '',
  style,
  speed = 0.6,
  tone = 'dark',
  maxPixels = 360_000,
}: {
  className?: string
  style?: CSSProperties
  speed?: number
  /** dark : chrome sur fond noir (bandeaux) ; light : métal clair (pastilles, texte noir dessus). */
  tone?: 'dark' | 'light'
  maxPixels?: number
}) {
  const reduced = useReducedMotion()
  if (!WEBGL) {
    return <div className={className} style={{ background: 'var(--chrome)', opacity: tone === 'light' ? 1 : 0.5, ...style }} />
  }
  return (
    <ReleaseGL>
    <LiquidMetal
      className={className}
      style={style}
      colorBack={tone === 'light' ? '#c9cad1' : '#1a1a1d'}
      colorTint="#ffffff"
      shape="none"
      repetition={1.5}
      softness={0.05}
      shiftRed={0.3}
      shiftBlue={0.3}
      distortion={0.1}
      contour={0.4}
      angle={90}
      scale={1}
      worldWidth={0}
      worldHeight={0}
      speed={reduced ? 0 : speed}
      maxPixelCount={maxPixels}
    />
    </ReleaseGL>
  )
}
