import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './auth/AuthProvider'
import { Layout } from './components/Layout'
import { importWithReload } from './lib/lazyLoad'
import { ExerciseDetail, ExerciseEdit, Library } from './pages/Library'
import { LiveSession } from './pages/LiveSession'
import { Join, Login } from './pages/Login'
import { Planning } from './pages/Planning'
import { Profile } from './pages/Profile'
import { ProgramDetail, Programs } from './pages/Programs'
import { SessionEditor } from './pages/SessionEditor'

// Les graphiques (lourds) ne sont chargés qu'en ouvrant l'onglet Suivi.
const Progress = lazy(importWithReload(() => import('./pages/Progress').then((m) => ({ default: m.Progress }))))
const ExerciseProgress = lazy(importWithReload(() => import('./pages/Progress').then((m) => ({ default: m.ExerciseProgress }))))

export default function App() {
  const { status } = useAuth()
  if (status === 'loading') {
    return (
      <div className="flex h-full items-center justify-center">
        <img src="/icons/icon-192.png" alt="Chocofit" className="size-16 rounded-[18px] shadow-[0_0_40px_rgba(255,255,255,0.15)]" />
      </div>
    )
  }
  if (status === 'signed-out') return <Login />
  if (status === 'needs-join') return <Join />
  return (
    <Routes>
      <Route path="/seance/:id/go" element={<LiveSession />} />
      <Route element={<Layout />}>
        {/* L'app s'ouvre directement sur le planning */}
        <Route index element={<Planning />} />
        <Route path="planning" element={<Planning />} />
        <Route path="seance/:id" element={<SessionEditor />} />
        <Route path="exercices" element={<Library />} />
        <Route path="exercices/nouveau" element={<ExerciseEdit />} />
        <Route path="exercices/:id" element={<ExerciseDetail />} />
        <Route path="exercices/:id/modifier" element={<ExerciseEdit />} />
        <Route path="suivi" element={<Suspense><Progress /></Suspense>} />
        <Route path="suivi/:exerciseId" element={<Suspense><ExerciseProgress /></Suspense>} />
        <Route path="profil" element={<Profile />} />
        <Route path="programmes" element={<Programs />} />
        <Route path="programmes/:id" element={<ProgramDetail />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
