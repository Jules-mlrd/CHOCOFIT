import { lazy, Suspense, type ComponentProps } from 'react'
import { ErrorBoundary } from './ErrorBoundary'

// Le moteur de shaders n'est chargé que quand un élément en chrome liquide s'affiche.
// Effet décoratif : s'il ne se charge pas, on garde un dégradé au lieu de faire planter la page.
const Logo = lazy(() => import('./Liquid').then((m) => ({ default: m.LiquidLogo })))
const Backdrop = lazy(() => import('./Liquid').then((m) => ({ default: m.LiquidBackdrop })))

export function LiquidLogo(props: ComponentProps<typeof Logo>) {
  const size = props.size ?? 160
  return (
    <ErrorBoundary fallback={<img src="/brand/mark.svg" alt="" width={size} height={size} />}>
      <Suspense fallback={<div style={{ width: size, height: size }} />}>
        <Logo {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}

export function LiquidBackdrop(props: ComponentProps<typeof Backdrop>) {
  const fallback = <div className={props.className} style={{ background: 'var(--chrome)', opacity: props.tone === 'light' ? 1 : 0.25, ...props.style }} />
  return (
    <ErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <Backdrop {...props} />
      </Suspense>
    </ErrorBoundary>
  )
}
