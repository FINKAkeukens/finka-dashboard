'use client'

import { useState } from 'react'
import { AlertCircle, Download, Eye, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import AutoTextarea from '@/components/ui/auto-textarea'
import { cn } from '@/lib/utils'
import { MontageNote, MontageWall, PlanRect } from '@/lib/types'
import { GENERAL_PREFIX, PLAN_PREFIX, generalNotes, noteCodes, planNotes, wallColor, wallLetter, wallNotes } from '@/lib/montage'

export interface MontageWallSuggestion {
  label: string
  image_url: string
}

// Wat er open staat om te bewerken: een nieuwe (noteId null) of bestaande
// notitie. wallId null = algemeen (zonder x/y) of een punt op de plattegrond
// (met x/y); bij een wand: zonder x/y voor de hele wand, met x/y een punt op
// het vooraanzicht.
interface Draft {
  noteId: string | null
  wallId: string | null
  x: number | null
  y: number | null
  kast: string
  body: string
  priority: boolean
}

const emptyDraft = (wallId: string | null, x: number | null = null, y: number | null = null): Draft => ({
  noteId: null,
  wallId,
  x,
  y,
  kast: '',
  body: '',
  priority: false,
})

const countLabel = (n: number) => (n === 1 ? '1 notitie' : `${n} notities`)

function fractionIn(el: HTMLElement, e: { clientX: number; clientY: number }) {
  const rect = el.getBoundingClientRect()
  return {
    x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
  }
}

export default function MontageTab({
  projectId,
  walls: initialWalls,
  notes: initialNotes,
  suggestions,
  quotePlattegrondUrl,
  customPlattegrondUrl,
}: {
  projectId: string
  walls: MontageWall[]
  notes: MontageNote[]
  suggestions: MontageWallSuggestion[]
  quotePlattegrondUrl: string | null
  customPlattegrondUrl: string | null
}) {
  const supabase = createClient()
  const [walls, setWalls] = useState(initialWalls)
  const [notes, setNotes] = useState(initialNotes)
  const [customPlan, setCustomPlan] = useState(customPlattegrondUrl)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')

  const planUrl = customPlan ?? quotePlattegrondUrl
  const prioCount = notes.filter((n) => n.priority).length

  async function uploadFile(file: File, prefix: string) {
    // Rechtstreeks naar Storage, net als de wandtekening in het aansluitschema
    // (zie AansluitschemaTekening.tsx): een uniek pad, geen upsert.
    const path = `${projectId}/${prefix}-${crypto.randomUUID()}-${file.name}`
    const { error: uploadError } = await supabase.storage
      .from('offer-images')
      .upload(path, file, { contentType: file.type || 'application/octet-stream' })
    if (uploadError) throw new Error(uploadError.message)
    return supabase.storage.from('offer-images').getPublicUrl(path).data.publicUrl
  }

  async function setPlan(url: string | null) {
    setError('')
    const { error: updError } = await supabase.from('finka_projects').update({ montage_plattegrond_url: url }).eq('id', projectId)
    if (updError) return setError(updError.message)
    setCustomPlan(url)
  }

  async function uploadPlan(file: File) {
    setBusy('plan')
    setError('')
    try {
      await setPlan(await uploadFile(file, 'montage-plattegrond'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload mislukt')
    } finally {
      setBusy(null)
    }
  }

  async function importSuggestions() {
    setBusy('import')
    setError('')
    const { data, error: insError } = await supabase
      .from('finka_montage_walls')
      .insert(suggestions.map((s, i) => ({ project_id: projectId, label: s.label, image_url: s.image_url, sort_order: i })))
      .select()
    setBusy(null)
    if (insError) return setError(insError.message)
    setWalls((data ?? []) as MontageWall[])
  }

  async function addWall() {
    setBusy('add')
    setError('')
    const { data, error: insError } = await supabase
      .from('finka_montage_walls')
      .insert({ project_id: projectId, label: `Wand ${wallLetter(walls.length)}`, sort_order: walls.length })
      .select()
      .single()
    setBusy(null)
    if (insError) return setError(insError.message)
    setWalls((prev) => [...prev, data as MontageWall])
  }

  async function updateWall(wall: MontageWall, patch: Partial<Pick<MontageWall, 'label' | 'image_url' | 'plan_rect'>>) {
    setError('')
    setWalls((prev) => prev.map((w) => (w.id === wall.id ? { ...w, ...patch } : w)))
    const { error: updError } = await supabase
      .from('finka_montage_walls')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', wall.id)
    if (updError) setError(updError.message)
  }

  async function uploadWallImage(wall: MontageWall, file: File) {
    setBusy(wall.id)
    setError('')
    try {
      await updateWall(wall, { image_url: await uploadFile(file, 'montage') })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload mislukt')
    } finally {
      setBusy(null)
    }
  }

  async function deleteWall(wall: MontageWall) {
    const n = notes.filter((x) => x.wall_id === wall.id).length
    if (!confirm(`${wall.label || 'Deze wand'} verwijderen${n ? `, met ${countLabel(n)}` : ''}?`)) return
    setError('')
    const { error: delError } = await supabase.from('finka_montage_walls').delete().eq('id', wall.id)
    if (delError) return setError(delError.message)
    setWalls((prev) => prev.filter((w) => w.id !== wall.id))
    setNotes((prev) => prev.filter((x) => x.wall_id !== wall.id))
    if (draft?.wallId === wall.id) setDraft(null)
  }

  // Klik op een afbeelding (wallId null = de plattegrond). Staat er al een
  // notitie van deze afbeelding open, dan verplaatst de klik het punt.
  function place(wallId: string | null, x: number, y: number) {
    if (draft && draft.wallId === wallId && (draft.noteId || draft.x != null)) setDraft({ ...draft, x, y })
    else setDraft(emptyDraft(wallId, x, y))
  }

  function editNote(note: MontageNote) {
    setDraft({
      noteId: note.id,
      wallId: note.wall_id,
      x: note.x,
      y: note.y,
      kast: note.kast ?? '',
      body: note.body,
      priority: note.priority,
    })
  }

  async function saveDraft() {
    if (!draft || !draft.body.trim()) return
    setSaving(true)
    setError('')
    const payload = {
      project_id: projectId,
      wall_id: draft.wallId,
      x: draft.x,
      y: draft.y,
      kast: draft.kast.trim() || null,
      body: draft.body.trim(),
      priority: draft.priority,
      updated_at: new Date().toISOString(),
    }
    const { data, error: saveError } = draft.noteId
      ? await supabase.from('finka_montage_notes').update(payload).eq('id', draft.noteId).select().single()
      : await supabase.from('finka_montage_notes').insert(payload).select().single()
    setSaving(false)
    if (saveError) return setError(saveError.message)
    const saved = data as MontageNote
    setNotes((prev) => (draft.noteId ? prev.map((n) => (n.id === saved.id ? saved : n)) : [...prev, saved]))
    setDraft(null)
  }

  async function togglePriority(note: MontageNote) {
    setError('')
    const priority = !note.priority
    setNotes((prev) => prev.map((n) => (n.id === note.id ? { ...n, priority } : n)))
    const { error: updError } = await supabase.from('finka_montage_notes').update({ priority }).eq('id', note.id)
    if (updError) setError(updError.message)
  }

  async function deleteNote(note: MontageNote) {
    if (!confirm('Deze notitie verwijderen?')) return
    setError('')
    const { error: delError } = await supabase.from('finka_montage_notes').delete().eq('id', note.id)
    if (delError) return setError(delError.message)
    setNotes((prev) => prev.filter((n) => n.id !== note.id))
    if (draft?.noteId === note.id) setDraft(null)
  }

  async function downloadPdf() {
    setDownloading(true)
    try {
      const res = await fetch(`/api/montage/${projectId}/pdf`)
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        alert(`PDF-download mislukt: ${body.error ?? res.statusText}`)
        return
      }
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = `montage-${projectId}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      setDownloading(false)
    }
  }

  const editor = (label: string, withKast: boolean) =>
    draft && (
      <NoteEditor
        label={label}
        draft={draft}
        withKast={withKast}
        saving={saving}
        onChange={(patch) => setDraft({ ...draft, ...patch })}
        onSave={saveDraft}
        onCancel={() => setDraft(null)}
      />
    )

  // Staat er een nieuwe notitie open voor deze plek? pinned = met een punt.
  const isNewAt = (wallId: string | null, pinned: boolean) =>
    !!draft && !draft.noteId && draft.wallId === wallId && (draft.x != null) === pinned

  const codes = noteCodes(notes, walls)

  const noteRow = (note: MontageNote) => {
    const code = codes.get(note.id) ?? ''
    const pinned = note.x != null && note.y != null
    return draft?.noteId === note.id ? (
      <div key={note.id}>
        {editor(`${code} bewerken${pinned ? ' (klik op de afbeelding om het punt te verplaatsen)' : ''}`, !!note.wall_id || pinned)}
      </div>
    ) : (
      <div
        key={note.id}
        className={cn(
          'flex items-start gap-3 px-3 py-2 rounded-lg border-l-4',
          note.priority ? 'bg-red-50 border-l-red-600' : 'bg-[#FAF9F7] border-l-[#E8E3DC]'
        )}
      >
        <CodeBadge code={code} priority={note.priority} />
        <div className="flex-1 min-w-0">
          {note.kast && (
            <span className="inline-block mb-0.5 text-[11px] font-semibold px-1.5 rounded-full bg-[#F0EDE9] text-[#1C1B19]">{note.kast}</span>
          )}
          <p className="text-sm text-[#1C1B19] whitespace-pre-wrap">{note.body}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
          <button
            type="button"
            onClick={() => togglePriority(note)}
            title={note.priority ? 'Let op weghalen' : 'Let op: komt rood en bovenaan in de PDF'}
            aria-pressed={note.priority}
          >
            <AlertCircle size={15} className={note.priority ? 'text-red-600' : 'text-[#9A948D] hover:text-red-600'} />
          </button>
          <button type="button" onClick={() => editNote(note)} title="Bewerken">
            <Pencil size={14} className="text-[#9A948D] hover:text-[#1C1B19]" />
          </button>
          <button type="button" onClick={() => deleteNote(note)} title="Verwijderen">
            <Trash2 size={14} className="text-[#9A948D] hover:text-red-600" />
          </button>
        </div>
      </div>
    )
  }

  // Punten op een afbeelding met hun code, plus het punt dat nu open staat
  // (nextCode = de code die een nieuwe opmerking hier krijgt).
  const pinsFor = (wallId: string | null, pinned: MontageNote[], nextCode: string): Pin[] => {
    const pins: Pin[] = pinned
      .filter((note) => draft?.noteId !== note.id)
      .map((note) => ({
        key: note.id,
        x: note.x!,
        y: note.y!,
        code: codes.get(note.id) ?? '',
        priority: note.priority,
        title: note.body,
        onClick: () => editNote(note),
      }))
    if (draft && draft.wallId === wallId && draft.x != null && draft.y != null) {
      const code = draft.noteId ? (codes.get(draft.noteId) ?? '') : nextCode
      pins.push({ key: 'draft', x: draft.x, y: draft.y, code, priority: false, title: '', onClick: () => {} })
    }
    return pins
  }

  const general = generalNotes(notes)
  const planPinned = planNotes(notes)

  return (
    <div className="max-w-4xl space-y-5">
      <div className="bg-white rounded-xl border border-[#DDD8D2] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1C1B19]">Montage-instructies</h2>
          <p className="text-sm text-[#6B6560]">
            {countLabel(notes.length)} · {walls.length === 1 ? '1 wand' : `${walls.length} wanden`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {prioCount > 0 && (
            <span className="text-xs font-semibold text-red-600 bg-red-50 rounded-full px-2.5 py-1">! {prioCount} × let op</span>
          )}
          <a
            href={`/montage/${projectId}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3 text-sm rounded-lg border border-[#DDD8D2] text-[#1C1B19] hover:bg-[#F7F5F2]"
          >
            <Eye size={14} /> Bekijken
          </a>
          <Button onClick={downloadPdf} disabled={downloading} className="h-9">
            <Download size={14} />
            {downloading ? 'PDF maken...' : 'PDF voor monteurs'}
          </Button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <section className="bg-white rounded-xl border border-[#DDD8D2]">
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-[#EFEBE6]">
          <div>
            <p className="text-sm font-semibold text-[#1C1B19]">Algemeen</p>
            <p className="text-xs text-[#6B6560]">Geldt voor de hele keuken; staat bovenaan de PDF</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setDraft(emptyDraft(null))}>
            <Plus size={13} /> Notitie
          </Button>
        </div>
        <div className="px-5 py-3 space-y-1.5">
          {!general.length && !isNewAt(null, false) && (
            <p className="text-sm text-[#9A948D]">Nog geen algemene notities, bijv. over toegang, sleutel of de ondergrond.</p>
          )}
          {general.map((n) => noteRow(n))}
          {isNewAt(null, false) && editor(`Nieuwe algemene notitie ${GENERAL_PREFIX}${general.length + 1}`, false)}
        </div>
      </section>

      <section className="bg-white rounded-xl border border-[#DDD8D2]">
        <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-[#EFEBE6]">
          <div className="flex-1 min-w-[200px]">
            <p className="text-sm font-semibold text-[#1C1B19]">Plattegrond</p>
            <p className="text-xs text-[#6B6560]">
              {customPlan ? 'Eigen upload' : quotePlattegrondUrl ? 'Uit de offerte' : 'Nog geen plattegrond'}
              {customPlan && quotePlattegrondUrl && (
                <>
                  {' · '}
                  <button type="button" onClick={() => setPlan(null)} className="underline hover:text-[#1C1B19]">
                    die van de offerte gebruiken
                  </button>
                </>
              )}
            </p>
          </div>
          <UploadButton label={planUrl ? 'Andere plattegrond' : 'Plattegrond uploaden'} busy={busy === 'plan'} onFile={uploadPlan} />
        </div>
        <div className="px-5 py-4 space-y-3">
          {planUrl ? (
            <PlanMarker
              url={planUrl}
              walls={walls}
              pins={pinsFor(null, planPinned, `${PLAN_PREFIX}${planPinned.length + 1}`)}
              onSaveRect={(wall, plan_rect) => updateWall(wall, { plan_rect })}
              onPlace={(x, y) => place(null, x, y)}
            />
          ) : (
            <div className="border border-dashed border-[#DDD8D2] rounded-lg px-4 py-8 text-center text-sm text-[#9A948D]">
              Upload een plattegrond om de wanden en opmerkingen aan te geven.
            </div>
          )}
          {(planPinned.length > 0 || isNewAt(null, true)) && (
            <div className="space-y-1.5">
              {planPinned.map((n) => noteRow(n))}
              {isNewAt(null, true) &&
                editor(`Nieuwe opmerking ${PLAN_PREFIX}${planPinned.length + 1} op de plattegrond (klik ergens anders om het punt te verplaatsen)`, true)}
            </div>
          )}
        </div>
      </section>

      {walls.map((wall, wallIndex) => {
        const { all, whole, pinned } = wallNotes(notes, wall.id)
        // Een nieuw punt sluit aan op de punten (de opmerkingen voor de hele
        // wand schuiven dan een nummer op); een nieuwe wandopmerking komt achteraan.
        const nextPinCode = `${wallLetter(wallIndex)}${pinned.length + 1}`
        const nextWholeCode = `${wallLetter(wallIndex)}${all.length + 1}`
        return (
          <section key={wall.id} className="bg-white rounded-xl border border-[#DDD8D2]">
            <div className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-[#EFEBE6]">
              <WallLetter index={wallIndex} />
              <div className="flex-1 min-w-[180px]">
                <input
                  defaultValue={wall.label}
                  onBlur={(e) => e.target.value !== wall.label && updateWall(wall, { label: e.target.value })}
                  placeholder="Naam wand, bijv. Achterwand"
                  className="w-full text-sm font-semibold text-[#1C1B19] bg-transparent border-b border-transparent hover:border-[#DDD8D2] focus:border-[#1C1B19] focus:outline-none py-0.5"
                />
                <p className="text-xs text-[#6B6560]">
                  {countLabel(whole.length + pinned.length)}
                  {pinned.length > 0 && ` · ${pinned.length} op het vooraanzicht`}
                </p>
              </div>
              <UploadButton
                label={wall.image_url ? 'Andere afbeelding' : 'Afbeelding uploaden'}
                busy={busy === wall.id}
                onFile={(file) => uploadWallImage(wall, file)}
              />
              <button type="button" onClick={() => deleteWall(wall)} title="Wand verwijderen">
                <Trash2 size={14} className="text-[#9A948D] hover:text-red-600" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#6B6560] uppercase tracking-wide">Op het vooraanzicht</p>
                {wall.image_url ? (
                  <>
                    <p className="text-xs text-[#9A948D]">Klik op de tekening om een punt met een opmerking te zetten.</p>
                    <PinImage
                      url={wall.image_url}
                      alt={wall.label}
                      pins={pinsFor(wall.id, pinned, nextPinCode)}
                      onClick={(e) => {
                        const { x, y } = fractionIn(e.currentTarget, e)
                        place(wall.id, x, y)
                      }}
                    />
                  </>
                ) : (
                  <div className="border border-dashed border-[#DDD8D2] rounded-lg px-4 py-8 text-center text-sm text-[#9A948D]">
                    Upload een vooraanzicht van deze wand om er punten op te zetten.
                  </div>
                )}
                {pinned.map((n) => noteRow(n))}
                {isNewAt(wall.id, true) && editor(`Nieuw punt ${nextPinCode} (klik ergens anders op de tekening om het te verplaatsen)`, true)}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-[#6B6560] uppercase tracking-wide">Algemeen bij deze wand</p>
                  <button
                    type="button"
                    onClick={() => setDraft(emptyDraft(wall.id))}
                    className="inline-flex items-center gap-1 text-xs text-[#6B6560] hover:text-[#1C1B19]"
                  >
                    <Plus size={12} /> Opmerking
                  </button>
                </div>
                {!whole.length && !isNewAt(wall.id, false) && <p className="text-sm text-[#9A948D]">Nog geen opmerkingen voor de hele wand.</p>}
                {whole.map((n) => noteRow(n))}
                {isNewAt(wall.id, false) && editor(`Nieuwe opmerking ${nextWholeCode} voor de hele wand`, true)}
              </div>
            </div>
          </section>
        )
      })}

      <div className="bg-white rounded-xl border border-dashed border-[#DDD8D2] px-5 py-4 flex flex-wrap items-center gap-3">
        {!walls.length && suggestions.length > 0 ? (
          <>
            <div className="flex gap-2">
              {suggestions.slice(0, 4).map((s) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={s.image_url} src={s.image_url} alt={s.label} className="h-12 w-auto rounded border border-[#DDD8D2]" />
              ))}
            </div>
            <p className="flex-1 min-w-[200px] text-sm text-[#6B6560]">
              {suggestions.length === 1 ? 'Er is 1 vooraanzicht' : `Er zijn ${suggestions.length} vooraanzichten`} uit het aansluitschema of de offerte.
            </p>
            <Button size="sm" onClick={importSuggestions} disabled={busy === 'import'}>
              {busy === 'import' ? 'Bezig...' : 'Overnemen'}
            </Button>
            <Button size="sm" variant="outline" onClick={addWall} disabled={busy === 'add'}>
              <Plus size={13} /> Lege wand
            </Button>
          </>
        ) : (
          <>
            <p className="flex-1 text-sm text-[#6B6560]">{walls.length ? 'Nog een wand of kookeiland?' : 'Nog geen wanden. Voeg een wand toe en upload het vooraanzicht.'}</p>
            <Button size="sm" variant="outline" onClick={addWall} disabled={busy === 'add'}>
              <Plus size={13} /> Wand toevoegen
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

interface Pin {
  key: string
  x: number
  y: number
  code: string
  priority: boolean
  title: string
  onClick: () => void
}

function UploadButton({ label, busy, onFile }: { label: string; busy: boolean; onFile: (file: File) => void }) {
  return (
    <label
      className={cn(
        'inline-flex items-center gap-1.5 h-8 px-3 text-xs rounded-lg border border-[#DDD8D2] text-[#1C1B19] hover:bg-[#F7F5F2] cursor-pointer',
        busy && 'opacity-50 pointer-events-none'
      )}
    >
      <ImagePlus size={13} />
      {busy ? 'Uploaden...' : label}
      <input
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onFile(file)
        }}
      />
    </label>
  )
}

function CodeBadge({ code, priority }: { code: string; priority: boolean }) {
  return (
    <span
      className={cn(
        'shrink-0 min-w-7 h-6 px-1.5 rounded-full text-white text-xs font-bold flex items-center justify-center',
        priority ? 'bg-red-600' : 'bg-[#1C1B19]'
      )}
    >
      {code}
    </span>
  )
}

function PinMarkers({ pins }: { pins: Pin[] }) {
  return pins.map((pin) => (
    <button
      key={pin.key}
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        pin.onClick()
      }}
      onPointerDown={(e) => e.stopPropagation()}
      title={pin.title}
      style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
      className={cn(
        'absolute -translate-x-1/2 -translate-y-1/2 min-w-7 h-7 px-1 rounded-full border-2 border-white shadow text-white text-xs font-bold whitespace-nowrap',
        pin.key === 'draft' ? 'bg-[#C9A96E] pointer-events-none' : pin.priority ? 'bg-red-600' : 'bg-[#1C1B19]'
      )}
    >
      {pin.code}
    </button>
  ))
}

function PinImage({
  url,
  alt,
  pins,
  onClick,
}: {
  url: string
  alt: string
  pins: Pin[]
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void
}) {
  return (
    <div onClick={onClick} className="relative border border-[#EFEBE6] rounded-lg overflow-hidden cursor-crosshair select-none">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={alt} className="w-full h-auto block pointer-events-none" draggable={false} />
      <PinMarkers pins={pins} />
    </div>
  )
}

function WallLetter({ index, small }: { index: number; small?: boolean }) {
  return (
    <span
      style={{ backgroundColor: wallColor(index) }}
      className={cn(
        'shrink-0 rounded-full text-white font-bold flex items-center justify-center',
        small ? 'w-5 h-5 text-[11px]' : 'w-7 h-7 text-sm'
      )}
    >
      {wallLetter(index)}
    </span>
  )
}

// Plattegrond in twee standen: per wand een gekleurd vak trekken (slepen; een
// klik op een vak kiest die wand), of genummerde opmerkingen plaatsen (klikken).
function PlanMarker({
  url,
  walls,
  pins,
  onSaveRect,
  onPlace,
}: {
  url: string
  walls: MontageWall[]
  pins: Pin[]
  onSaveRect: (wall: MontageWall, rect: PlanRect | null) => void
  onPlace: (x: number, y: number) => void
}) {
  const [mode, setMode] = useState<'wanden' | 'opmerkingen'>(() =>
    walls.some((w) => !w.plan_rect) ? 'wanden' : 'opmerkingen'
  )
  const [selectedId, setSelectedId] = useState(() => (walls.find((w) => !w.plan_rect) ?? walls[0])?.id ?? null)
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const selectedIndex = Math.max(0, walls.findIndex((w) => w.id === selectedId))
  const selected: MontageWall | undefined = walls[selectedIndex]
  const marking = mode === 'wanden' && !!selected

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag || !selected) return
    const { x, y } = fractionIn(e.currentTarget, e)
    const rect = { x: Math.min(drag.x0, x), y: Math.min(drag.y0, y), w: Math.abs(x - drag.x0), h: Math.abs(y - drag.y0) }
    setDrag(null)
    if (rect.w < 0.01 && rect.h < 0.01) {
      // Een klik: kies de wand waarvan het vak hier ligt (bovenste eerst).
      const hit = [...walls]
        .reverse()
        .find((w) => w.plan_rect && x >= w.plan_rect.x && x <= w.plan_rect.x + w.plan_rect.w && y >= w.plan_rect.y && y <= w.plan_rect.y + w.plan_rect.h)
      if (hit) setSelectedId(hit.id)
      return
    }
    onSaveRect(selected, rect)
    // Door naar de volgende wand die nog geen vak heeft.
    const next = walls.find((w, i) => i > selectedIndex && !w.plan_rect)
    if (next) setSelectedId(next.id)
  }

  const preview = drag && {
    x: Math.min(drag.x0, drag.x1),
    y: Math.min(drag.y0, drag.y1),
    w: Math.abs(drag.x1 - drag.x0),
    h: Math.abs(drag.y1 - drag.y0),
  }
  const box = (r: PlanRect) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-[#DDD8D2] bg-white p-0.5">
          {(['wanden', 'opmerkingen'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                'px-3 py-1 text-xs rounded-md transition-colors',
                mode === m ? 'bg-[#1C1B19] text-white' : 'text-[#6B6560] hover:text-[#1C1B19]'
              )}
            >
              {m === 'wanden' ? 'Wanden aangeven' : 'Opmerkingen plaatsen'}
            </button>
          ))}
        </div>
        <p className="text-xs text-[#9A948D]">
          {mode === 'opmerkingen'
            ? 'Klik op de plattegrond om een genummerde opmerking te plaatsen.'
            : walls.length
              ? 'Kies een wand en trek een vak over die wand.'
              : 'Voeg eerst hieronder wanden toe.'}
        </p>
      </div>

      {mode === 'wanden' && walls.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {walls.map((w, i) => (
            <button
              key={w.id}
              type="button"
              onClick={() => setSelectedId(w.id)}
              className={cn(
                'inline-flex items-center gap-2 h-8 pl-1.5 pr-3 rounded-full border text-sm',
                w.id === selectedId ? 'border-[#1C1B19] bg-[#F7F5F2] text-[#1C1B19] font-medium' : 'border-[#DDD8D2] text-[#6B6560]'
              )}
            >
              <WallLetter index={i} small />
              {w.label || `Wand ${wallLetter(i)}`}
              {!w.plan_rect && <span className="text-[11px] text-[#9A948D]">(nog niet aangegeven)</span>}
            </button>
          ))}
          {selected?.plan_rect && (
            <button type="button" onClick={() => onSaveRect(selected, null)} className="text-xs text-[#9A948D] hover:text-red-600">
              Vak wissen
            </button>
          )}
        </div>
      )}

      <div
        onPointerDown={(e) => {
          if (!marking) return
          e.currentTarget.setPointerCapture(e.pointerId)
          const { x, y } = fractionIn(e.currentTarget, e)
          setDrag({ x0: x, y0: y, x1: x, y1: y })
        }}
        onPointerMove={(e) => {
          if (!drag) return
          const { x, y } = fractionIn(e.currentTarget, e)
          setDrag({ ...drag, x1: x, y1: y })
        }}
        onPointerUp={handlePointerUp}
        onClick={(e) => {
          if (mode !== 'opmerkingen') return
          const { x, y } = fractionIn(e.currentTarget, e)
          onPlace(x, y)
        }}
        className={cn(
          'relative border border-[#EFEBE6] rounded-lg overflow-hidden select-none touch-none',
          mode === 'opmerkingen' || marking ? 'cursor-crosshair' : 'cursor-default'
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="Plattegrond" className="w-full h-auto block pointer-events-none" draggable={false} />
        {walls.map((w, i) =>
          w.plan_rect ? (
            <div
              key={w.id}
              style={{ ...box(w.plan_rect), borderColor: wallColor(i), backgroundColor: `${wallColor(i)}33` }}
              className={cn(
                'absolute flex items-center justify-center pointer-events-none',
                mode === 'wanden' && w.id === selectedId ? 'border-[3px]' : 'border-2'
              )}
            >
              <WallLetter index={i} />
            </div>
          ) : null
        )}
        {preview && (
          <div
            style={{ ...box(preview), borderColor: wallColor(selectedIndex), backgroundColor: `${wallColor(selectedIndex)}22` }}
            className="absolute border-2 border-dashed pointer-events-none"
          />
        )}
        <PinMarkers pins={pins} />
      </div>
    </div>
  )
}

function NoteEditor({
  label,
  draft,
  withKast,
  saving,
  onChange,
  onSave,
  onCancel,
}: {
  label: string
  draft: Draft
  withKast: boolean
  saving: boolean
  onChange: (patch: Partial<Draft>) => void
  onSave: () => void
  onCancel: () => void
}) {
  return (
    <div className="rounded-lg border border-[#C9A96E] bg-[#FFFBF3] p-3 space-y-2">
      <p className="text-xs font-semibold text-[#6B6560]">{label}</p>
      <div className="flex flex-wrap gap-2">
        {withKast && (
          <input
            value={draft.kast}
            onChange={(e) => onChange({ kast: e.target.value })}
            placeholder="Kast (optioneel), bijv. C5"
            className="h-9 w-48 px-3 text-sm bg-white border border-[#DDD8D2] rounded-lg focus:outline-none focus:border-[#1C1B19]"
          />
        )}
        <AutoTextarea
          value={draft.body}
          onChange={(body) => onChange({ body })}
          placeholder="Wat moet de monteur hier weten?"
          className="flex-1 min-w-[240px] min-h-[2.25rem] px-3 py-2 text-sm bg-white border border-[#DDD8D2] rounded-lg focus:outline-none focus:border-[#1C1B19]"
        />
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange({ priority: !draft.priority })}
          aria-pressed={draft.priority}
          className={cn(
            'h-8 px-3 text-xs font-semibold rounded-lg border',
            draft.priority ? 'bg-red-600 border-red-600 text-white' : 'bg-white border-[#DDD8D2] text-[#6B6560] hover:text-red-600'
          )}
        >
          ! Let op
        </button>
        <span className="text-xs text-[#9A948D]">Komt rood en bovenaan in de PDF</span>
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Annuleren
          </Button>
          <Button size="sm" onClick={onSave} disabled={saving || !draft.body.trim()}>
            {saving ? 'Opslaan...' : 'Opslaan'}
          </Button>
        </div>
      </div>
    </div>
  )
}
