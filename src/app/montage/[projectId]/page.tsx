export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { isStaffUser } from '@/lib/portal'
import { redirect, notFound } from 'next/navigation'
import { MontageNote, MontageWall, Project, ProjectMilestone } from '@/lib/types'
import { generalNotes, noteCodes, planNotes, wallColor, wallLetter, wallNotes } from '@/lib/montage'
import { formatProjectDate, projectDates } from '@/lib/project-dates'
import PrintButton from '@/app/aansluitschema/[projectId]/PrintButton'
import DownloadButton from './DownloadButton'

type ProjectWithCustomer = Project & {
  customer: { first_name: string; last_name: string; address: string | null; city: string | null; phone: string | null } | null
}

const RED = '#DC2626'

// Eén opmerking met zijn code (Z1, P1, A1 …), "let op" en een vakje om af te vinken.
function NoteLine({ note, code }: { note: MontageNote; code: string }) {
  return (
    <div className={`note${note.priority ? ' prio' : ''}`}>
      <span className={`code${note.priority ? ' prio' : ''}`}>{code}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        {(note.kast || note.priority) && (
          <div className="label" style={{ color: note.priority ? RED : '#6B6560', marginBottom: 2 }}>
            {note.priority ? 'Let op' : ''}
            {note.priority && note.kast ? ' · ' : ''}
            {note.kast}
          </div>
        )}
        <span className="note-text">{note.body}</span>
      </div>
      <span className="check" />
    </div>
  )
}

// Punten op een afbeelding, met dezelfde code als in de lijst ernaast.
function Pins({ notes, codes }: { notes: MontageNote[]; codes: Map<string, string> }) {
  return notes.map((n) => (
    <span
      key={n.id}
      className={`code${n.priority ? ' prio' : ''}`}
      style={{
        position: 'absolute',
        left: `${n.x! * 100}%`,
        top: `${n.y! * 100}%`,
        transform: 'translate(-50%, -50%)',
        border: '2px solid #fff',
        boxShadow: '0 1px 3px rgba(0,0,0,0.35)',
      }}
    >
      {codes.get(n.id)}
    </span>
  ))
}

// Montage-instructies voor de monteurs (intern): A4 liggend. Eerst de
// algemene opmerkingen en de plattegrond (met de wanden en opmerkingen erop),
// daarna per wand het vooraanzicht met de punten en de bijbehorende instructies.
export default async function MontagePrintPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!(await isStaffUser(user.id))) notFound()

  const [{ data: project }, { data: wallsData }, { data: notesData }, { data: quote }, { data: milestones }] = await Promise.all([
    supabase
      .from('finka_projects')
      .select('*, customer:finka_customers(first_name, last_name, address, city, phone)')
      .eq('id', projectId)
      .maybeSingle() as unknown as Promise<{ data: ProjectWithCustomer | null }>,
    supabase.from('finka_montage_walls').select('*').eq('project_id', projectId).order('sort_order'),
    supabase.from('finka_montage_notes').select('*').eq('project_id', projectId),
    supabase
      .from('finka_quotes')
      .select('plattegrond_url')
      .eq('project_id', projectId)
      .is('archived_at', null)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from('finka_project_milestones').select('milestone_key, date').eq('project_id', projectId).eq('milestone_key', 'montage_start'),
  ])
  if (!project) notFound()

  const walls = (wallsData ?? []) as MontageWall[]
  const notes = (notesData ?? []) as MontageNote[]
  const codes = noteCodes(notes, walls)
  const code = (n: MontageNote) => codes.get(n.id) ?? ''
  const general = generalNotes(notes)
  const plattegrond = project.montage_plattegrond_url ?? (quote as { plattegrond_url: string | null } | null)?.plattegrond_url ?? null
  const planPinned = plattegrond ? planNotes(notes) : []
  const montage = projectDates(project, { milestones: (milestones ?? []) as Pick<ProjectMilestone, 'milestone_key' | 'date'>[] }).montage.date
  const customer = project.customer
  const address = [customer?.address, customer?.city].filter(Boolean).join(', ')
  // Wanden zonder afbeelding én zonder notities hebben niets te melden. De
  // letter (en kleur) hoort bij de plek in de lijst van alle wanden, ook als
  // er een wand wordt overgeslagen.
  const wallPages = walls
    .map((wall, index) => ({ wall, index, ...wallNotes(notes, wall.id) }))
    .filter((w) => w.wall.image_url || w.all.length)

  return (
    <>
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'DM Sans', Arial, sans-serif; background: #fff; color: #1C1B19; font-size: 12px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .page { background: #fff; }
        .page > * + * { margin-top: 6mm; }
        .keep { break-inside: avoid; }
        .head { display: flex; align-items: flex-end; justify-content: space-between; gap: 10mm; padding-bottom: 4mm; border-bottom: 2px solid #1C1B19; }
        .label { font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #6B6560; }
        .note { display: flex; gap: 10px; align-items: flex-start; padding: 8px 10px; border-left: 4px solid #DDD8D2; border-bottom: 1px solid #EFEBE6; break-inside: avoid; }
        .note.prio { background: #FEF2F2; border-left-color: ${RED}; }
        .note-text { font-size: 14px; line-height: 1.45; white-space: pre-wrap; }
        .code { flex: none; min-width: 30px; height: 26px; padding: 0 6px; border-radius: 999px; background: #1C1B19; color: #fff; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; white-space: nowrap; }
        .code.prio { background: ${RED}; }
        .wallnum { flex: none; border-radius: 999px; color: #fff; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
        .check { flex: none; width: 16px; height: 16px; margin-top: 4px; border: 1.5px solid #1C1B19; border-radius: 3px; }
        @media print {
          @page { size: A4 landscape; margin: 12mm 14mm 14mm; }
          .no-print { display: none !important; }
          .page + .page { break-before: page; }
        }
        @media screen {
          body { background: #e5e5e5; }
          .pages { display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 24px 0 48px; }
          .page { width: 297mm; min-height: 210mm; padding: 12mm 14mm 14mm; box-shadow: 0 2px 16px rgba(0,0,0,0.12); }
        }
      `}</style>

      <div className="no-print fixed top-0 left-0 right-0 z-50 bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <a href={`/projecten/${projectId}?tab=montage`} className="text-sm text-gray-500 hover:text-gray-800">
          ← Terug naar het project
        </a>
        <div className="flex items-center gap-3">
          <DownloadButton projectId={projectId} />
          <PrintButton />
        </div>
      </div>
      <div className="no-print" style={{ height: 57 }} />

      <div className="pages">
        <div className="page">
          <div className="head">
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.18em' }}>FINKA</div>
              <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>Montage-instructies · {project.title}</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: '3px 14px', fontSize: 12 }}>
              <span style={{ color: '#6B6560' }}>Klant</span>
              <span style={{ fontWeight: 600 }}>{customer ? `${customer.first_name} ${customer.last_name}` : '—'}</span>
              <span style={{ color: '#6B6560' }}>Adres</span>
              <span style={{ fontWeight: 600 }}>{address || '—'}</span>
              <span style={{ color: '#6B6560' }}>Telefoon</span>
              <span style={{ fontWeight: 600 }}>{customer?.phone || '—'}</span>
              <span style={{ color: '#6B6560' }}>Start montage</span>
              <span style={{ fontWeight: 600 }}>{formatProjectDate(montage)}</span>
            </div>
          </div>

          <p style={{ fontSize: 14, fontWeight: 600, marginTop: '4mm' }}>Bij vragen, bel Merel (06-16165175) of Kieke (06-51315775)</p>

          <div>
            <div className="label" style={{ marginBottom: 6 }}>Eerst lezen: algemeen</div>
            {general.length ? (
              general.map((n) => <NoteLine key={n.id} note={n} code={code(n)} />)
            ) : (
              <p style={{ color: '#9A948D' }}>Geen algemene opmerkingen.</p>
            )}
          </div>

          <div style={{ display: 'flex', gap: '10mm', alignItems: 'flex-start' }}>
            {plattegrond && (
              <div style={{ flex: '0 0 55%' }}>
                <div className="label" style={{ marginBottom: 6 }}>Plattegrond</div>
                <div className="keep" style={{ position: 'relative', display: 'inline-block' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    id="plattegrond"
                    src={plattegrond}
                    alt="Plattegrond"
                    style={{ display: 'block', maxWidth: '100%', maxHeight: '120mm', border: '1px solid #EFEBE6' }}
                  />
                  {walls.map((wall, index) =>
                    wall.plan_rect ? (
                      <div
                        key={wall.id}
                        style={{
                          position: 'absolute',
                          left: `${wall.plan_rect.x * 100}%`,
                          top: `${wall.plan_rect.y * 100}%`,
                          width: `${wall.plan_rect.w * 100}%`,
                          height: `${wall.plan_rect.h * 100}%`,
                          border: `2px solid ${wallColor(index)}`,
                          background: `${wallColor(index)}33`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <span className="wallnum" style={{ width: 24, height: 24, fontSize: 13, background: wallColor(index) }}>
                          {wallLetter(index)}
                        </span>
                      </div>
                    ) : null
                  )}
                  <Pins notes={planPinned} codes={codes} />
                </div>
              </div>
            )}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {planPinned.length > 0 && (
                <div>
                  <div className="label" style={{ marginBottom: 6 }}>Op de plattegrond</div>
                  {planPinned.map((n) => (
                    <NoteLine key={n.id} note={n} code={code(n)} />
                  ))}
                </div>
              )}

              {wallPages.length > 0 && (
                <div style={{ marginTop: planPinned.length ? 8 : 0 }}>
                  <div className="label" style={{ marginBottom: 6 }}>Wanden</div>
                  {wallPages.map(({ wall, index, all }) => {
                    const prio = all.filter((n) => n.priority).length
                    return (
                      <div key={wall.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '6px 0', borderBottom: '1px solid #EFEBE6', fontSize: 13 }}>
                        <span className="wallnum" style={{ width: 22, height: 22, fontSize: 12, background: wallColor(index) }}>
                          {wallLetter(index)}
                        </span>
                        <span style={{ flex: 1, fontWeight: 600 }}>{wall.label || `Wand ${wallLetter(index)}`}</span>
                        <span style={{ color: '#6B6560' }}>{all.length === 1 ? '1 opmerking' : `${all.length} opmerkingen`}</span>
                        {prio > 0 && <span style={{ color: RED, fontWeight: 600 }}>{prio} × let op</span>}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {wallPages.map(({ wall, index, whole, pinned }) => (
          <div key={wall.id} className="page">
            <div className="head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="wallnum" style={{ width: 38, height: 38, fontSize: 20, background: wallColor(index) }}>
                  {wallLetter(index)}
                </span>
                <span style={{ fontSize: 22, fontWeight: 700 }}>{wall.label || `Wand ${wallLetter(index)}`}</span>
              </div>
              <div style={{ fontSize: 12, color: '#6B6560' }}>
                {whole.length + pinned.length} opmerkingen{pinned.length > 0 && ` · ${pinned.length} op het vooraanzicht`}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8mm', alignItems: 'flex-start' }}>
              {wall.image_url && (
                <div style={{ flex: pinned.length || whole.length ? '0 0 58%' : '1 1 auto', display: 'flex', justifyContent: 'center' }}>
                  <div className="keep" style={{ position: 'relative', display: 'inline-block' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={wall.image_url} alt={wall.label} style={{ display: 'block', maxWidth: '100%', maxHeight: '140mm' }} />
                    <Pins notes={pinned} codes={codes} />
                  </div>
                </div>
              )}
              {/* Rechts naast het vooraanzicht: eerst de punten, dan de hele wand —
                  zo past een wand meestal op één pagina. */}
              {(pinned.length > 0 || whole.length > 0) && (
                <div style={{ flex: 1, minWidth: 0 }}>
                  {pinned.map((n) => (
                    <NoteLine key={n.id} note={n} code={code(n)} />
                  ))}
                  {whole.length > 0 && (
                    <>
                      <div className="label" style={{ margin: pinned.length ? '12px 0 6px' : '0 0 6px' }}>Hele wand</div>
                      {whole.map((n) => (
                        <NoteLine key={n.id} note={n} code={code(n)} />
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* De plattegrond mag niet over twee pagina's (.keep); laat hem krimpen
          tot hij past in wat er op pagina 1 onder de algemene opmerkingen
          over is (184 mm = A4 liggend min de @page-marges), anders schuift
          hij in z'n geheel door naar pagina 2. */}
      <script
        dangerouslySetInnerHTML={{
          __html: `(function () {
  var img = document.getElementById('plattegrond');
  if (!img) return;
  var mm = 96 / 25.4;
  var page = img.closest('.page');
  var top = img.getBoundingClientRect().top - page.getBoundingClientRect().top - parseFloat(getComputedStyle(page).paddingTop);
  img.style.maxHeight = Math.max(60 * mm, Math.min(120 * mm, 184 * mm - top - 6 * mm)) + 'px';
})();`,
        }}
      />
    </>
  )
}
