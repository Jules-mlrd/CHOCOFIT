import { lazy, Suspense, type ComponentProps } from 'react'

// Le moteur de shaders n'est chargé que quand un élément en chrome liquide s'affiche.
const Logo = lazy(() => import('./Liquid').then((m) => ({ default: m.LiquidLogo })))
const Backdrop = lazy(() => import('./Liquid').then((m) => ({ default: m.LiquidBackdrop })))

export function LiquidLogo(props: ComponentProps<typeof Logo>) {
  const size = props.size ?? 160
  return (
    <Suspense fallback={<div style={{ width: size, height: size }} />}>
      <Logo {...props} />
    </Suspense>
  )
}

export function LiquidBackdrop(props: ComponentProps<typeof Backdrop>) {
  return (
    <Suspense
      fallback={<div className={props.className} style={{ background: 'var(--chrome)', opacity: props.tone === 'light' ? 1 : 0.25, ...props.style }} />}
    >
      <Backdrop {...props} />
    </Suspense>
  )
}
