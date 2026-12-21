import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { createHmac, timingSafeEqual } from 'crypto'

// Moneybird meldt hier wijzigingen in verkoopfacturen en documenten (webhook
// met de groepen sales_invoice en document). We gooien dan de gecachte
// Moneybird-lijsten weg (tag 'moneybird', zie src/lib/moneybird.ts), zodat het
// volgende bezoek meteen de nieuwe stand ophaalt.
//
// Echtheid: de header Moneybird-Signature ("t=<unix>,v1=<hex>[,v1=…]") is een
// HMAC-SHA256 over "<t>.<ruwe body>" met de geheime sleutel die Moneybird bij
// het aanmelden één keer teruggeeft (MONEYBIRD_WEBHOOK_SECRET). Moneybird wil
// bij het aanmelden een 200 terug — daarom geeft een verzoek zónder
// handtekening wel 200, maar doet het niets.
function validSignature(header: string, body: string, secret: string) {
  const parts = header.split(',').map((p) => p.trim().split('='))
  const t = parts.find(([k]) => k === 't')?.[1]
  const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v)
  if (!t || !signatures.length) return false
  const expected = Buffer.from(createHmac('sha256', secret).update(`${t}.${body}`).digest('hex'))
  return signatures.some((sig) => {
    const given = Buffer.from(sig ?? '')
    return given.length === expected.length && timingSafeEqual(given, expected)
  })
}

export async function POST(request: NextRequest) {
  const body = await request.text()
  const signature = request.headers.get('moneybird-signature')
  if (!signature) return NextResponse.json({ ok: true })

  const secret = process.env.MONEYBIRD_WEBHOOK_SECRET
  if (!secret || !validSignature(signature, body, secret)) {
    return NextResponse.json({ error: 'Ongeldige handtekening' }, { status: 401 })
  }

  revalidateTag('moneybird', { expire: 0 })
  return NextResponse.json({ ok: true })
}
