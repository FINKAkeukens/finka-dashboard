import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isStaffUser } from '@/lib/portal'
import { renderPdf } from '@/lib/pdf'

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// Montage-instructies als PDF (intern, alleen staff) — print /montage/[id],
// net als het aansluitschema.
export async function GET(request: NextRequest, { params }: { params: Promise<{ projectId: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Niet ingelogd' }, { status: 401 })
  }
  if (!(await isStaffUser(user.id))) {
    return NextResponse.json({ error: 'Niet gevonden' }, { status: 404 })
  }

  const { projectId } = await params
  const { data: project } = await supabase.from('finka_projects').select('title').eq('id', projectId).maybeSingle()
  const title = escapeHtml((project as { title: string } | null)?.title ?? '')
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin
  const cookieHeader = request.headers.get('cookie') ?? ''

  try {
    // Paginanummers als echte voettekst: de inhoud loopt vrij over de pagina's
    // (zie montage/[projectId]/page.tsx), dus het aantal is vooraf niet bekend.
    const pdf = await renderPdf(`${baseUrl}/montage/${projectId}`, cookieHeader, {
      footerTemplate: `<div style="box-sizing:border-box;width:100%;padding:4px 14mm 0;display:flex;justify-content:space-between;font-family:Arial,sans-serif;font-size:8px;color:#9A948D">
        <span>FINKA · Montage-instructies · ${title}</span>
        <span>Pagina <span class="pageNumber"></span> van <span class="totalPages"></span></span>
      </div>`,
    })
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="montage-${projectId}.pdf"`,
      },
    })
  } catch (err) {
    console.error('PDF-generatie mislukt:', err)
    return NextResponse.json({ error: 'PDF-generatie mislukt' }, { status: 500 })
  }
}
