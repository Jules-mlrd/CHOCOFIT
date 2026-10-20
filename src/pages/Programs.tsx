import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { TextField } from '../components/Fields'
import { Icon } from '../components/Icon'
import { BackButton, Empty, PageHeader } from '../components/Layout'
import { SessionCard } from '../components/SessionCard'
import { DatedSession } from './Today'
import { Sheet } from '../components/Sheet'
import { newId, patchRow, putRow } from '../db/repo'
import { copyProgram, deleteSession, toDay } from '../domain/planning'
import { useProgram, useProgramSessions, usePrograms } from '../hooks/data'

export function Programs() {
  const { activeOwnerId } = useAuth()
  const programs = usePrograms(activeOwnerId)
  const navigate = useNavigate()

  async function create() {
    const p = await putRow('programs', { id: newId(), owner_id: activeOwnerId, name: 'Nouveau programme', start_date: toDay(new Date()), notes: null })
    navigate(`/programmes/${p.id}`)
  }

  return (
    <>
      <PageHeader
        title="Programmes"
        back={<BackButton onClick={() => navigate(-1)} />}
        right={
          <button className="glass flex size-10 items-center justify-center rounded-full" onClick={create} aria-label="Nouveau programme">
            <Icon name="plus" className="size-5" strokeWidth={1.75} />
          </button>
        }
      />
      <div className="px-4">
        {programs?.length === 0 && (
          <Empty title="Aucun programme">
            Un programme regroupe des séances, par exemple « Force 8 semaines ». Il se copie vers un athlète en un geste.
          </Empty>
        )}
        {!!programs?.length && <div className="panel">{programs.map((p) => (
          <Link key={p.id} to={`/programmes/${p.id}`} className="flex items-center gap-3 py-3 hairline">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{p.name}</p>
              {p.start_date && <p className="text-sm text-soft">Débute le {format(parseISO(p.start_date), 'd MMMM yyyy', { locale: fr })}</p>}
            </div>
            <Icon name="right" className="size-4 text-faint" strokeWidth={1.75} />
          </Link>
        ))}</div>}
      </div>
    </>
  )
}

export function ProgramDetail() {
  const { id } = useParams()
  const program = useProgram(id)
  const sessions = useProgramSessions(id) ?? []
  const navigate = useNavigate()
  const { people, me } = useAuth()
  const [copyOpen, setCopyOpen] = useState(false)
  const [target, setTarget] = useState('')
  const [start, setStart] = useState(toDay(new Date()))

  if (program === null || program?.deleted) return <Empty icon="folder" title="Programme introuvable" />
  if (!program) return null

  async function addSession() {
    const last = sessions.filter((s) => s.scheduled_date).at(-1)?.scheduled_date
    const s = await putRow('sessions', {
      id: newId(),
      owner_id: program!.owner_id,
      program_id: program!.id,
      title: `Séance ${String.fromCharCode(65 + (sessions.length % 26))}`,
      scheduled_date: last ?? program!.start_date ?? toDay(new Date()),
      position: 0,
      status: 'planned',
      notes: null,
      started_at: null,
      completed_at: null,
    })
    navigate(`/seance/${s.id}`)
  }

  const targetId = target || me?.id || ''

  return (
    <>
      <PageHeader title={program.name} back={<BackButton onClick={() => navigate(-1)} />} />
      <div className="flex flex-col gap-4 px-4">
        <div className="flex flex-col gap-4">
          <div>
            <label className="label" htmlFor="p-name">Nom</label>
            <TextField id="p-name" value={program.name} onCommit={(name) => patchRow('programs', program.id, { name: name || 'Programme' })} />
          </div>
          <div>
            <label className="label" htmlFor="p-start">Date de début</label>
            <input id="p-start" type="date" className="field" value={program.start_date ?? ''} onChange={(e) => patchRow('programs', program.id, { start_date: e.target.value || null })} />
          </div>
          <div>
            <label className="label" htmlFor="p-notes">Notes</label>
            <TextField id="p-notes" multiline value={program.notes} onCommit={(notes) => patchRow('programs', program.id, { notes: notes || null })} placeholder="Objectif, progression prévue…" />
          </div>
        </div>

        <section>
          <h2 className="section">Séances</h2>
          {sessions.length > 0 && <div className="panel mt-3">
            {sessions.map((s) =>
              s.scheduled_date ? (
                <DatedSession key={s.id} session={s} />
              ) : (
                <SessionCard key={s.id} session={s} />
              ),
            )}
          </div>}
          <button className="btn-ghost mt-4" onClick={addSession}>
            <Icon name="plus" className="size-[18px]" strokeWidth={1.75} /> Ajouter une séance
          </button>
          <p className="mt-2 text-sm text-soft">Une séance existante se rattache aussi depuis son écran, champ « Programme ».</p>
        </section>

        <button className="btn-primary" onClick={() => setCopyOpen(true)} disabled={!sessions.length}>
          Copier le programme
        </button>
        <button
          className="btn-danger self-start px-0"
          onClick={async () => {
            if (!confirm(`Supprimer le programme et ses ${sessions.length} séance(s) ?`)) return
            for (const s of sessions) await deleteSession(s.id)
            await patchRow('programs', program.id, { deleted: true })
            navigate('/programmes', { replace: true })
          }}
        >
          Supprimer le programme
        </button>
      </div>

      <Sheet open={copyOpen} onClose={() => setCopyOpen(false)} title="Copier le programme">
        <div className="flex flex-col gap-3">
          <p className="text-soft">Les séances sont recopiées sans les résultats, avec les dates décalées à partir du nouveau début.</p>
          {people.length > 1 && (
            <div>
              <label className="label" htmlFor="cp-owner">Pour</label>
              <select id="cp-owner" className="field" value={targetId} onChange={(e) => setTarget(e.target.value)}>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.id === me?.id ? 'Moi' : p.display_name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label" htmlFor="cp-start">Nouveau début</label>
            <input id="cp-start" type="date" className="field" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <button
            className="btn-primary"
            disabled={!start}
            onClick={async () => {
              const pid = await copyProgram(program.id, targetId, start)
              setCopyOpen(false)
              alert('Programme copié ✓')
              if (targetId === program.owner_id) navigate(`/programmes/${pid}`)
            }}
          >
            Copier
          </button>
        </div>
      </Sheet>
    </>
  )
}
