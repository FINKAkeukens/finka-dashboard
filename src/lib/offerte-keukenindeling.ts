import 'server-only'
import { createServiceClient } from '@/lib/supabase/service'
import { laadKeuzemodule } from '@/lib/keuzemodule/pakket'
import { kastNaam } from '@/lib/keuzemodule/klantlaag'
import { parseProtectedUrl } from '@/lib/storage-url'
import { kastAfbeeldingenUitCatalogus } from '@/lib/keuzemodule/catalogus-afbeeldingen'
import type { QuoteHeleKeukenRegel } from '@/lib/types'
import type { Keukenindeling } from './offerte-kasten'

// De keukenindeling van een project zoals de offerte hem nodig heeft (zie
// src/lib/offerte-kasten.ts). null = het project heeft geen keukenindeling.
export async function laadKeukenindelingVoorOfferte(projectId: string): Promise<Keukenindeling | null> {
  const service = createServiceClient()
  const { instelling, kasten: alle } = await laadKeuzemodule(service, projectId)
  if (!instelling) return null
  const kasten = alle.filter((k) => k.zichtbaar && k.soort !== 'overig')
  if (!kasten.length) return null

  // Tekeningen staan in een privé bucket: één batch kortlevende links.
  const plattegrondPad = parseProtectedUrl(instelling.plattegrond?.afbeelding)?.path
  const paden = [...kasten.map((k) => parseProtectedUrl(k.data?.afbeelding)?.path), plattegrondPad].filter((p): p is string => !!p)
  const getekend = new Map<string, string>()
  if (paden.length) {
    const { data } = await service.storage.from('project-documenten').createSignedUrls(paden, 3600)
    for (const d of data ?? []) if (d.path && d.signedUrl) getekend.set(d.path, d.signedUrl)
  }
  // Geen tekening uit de elementenlijst: die uit de catalogus.
  const uitCatalogus = await kastAfbeeldingenUitCatalogus(service, kasten.map((k) => k.code))

  // Namen en staaltjes van binnenkleur en greep uit de catalogus.
  const v = instelling.voorstel ?? {}
  const codes = [v.corpus, v.greep].filter((c): c is string => !!c)
  const { data: catalogus } = await service.from('finka_catalogi').select('id').eq('actief', true).maybeSingle()
  // Ook het model: de frontfoto van de modelpagina (code = modelnaam).
  if (instelling.model) codes.push(instelling.model)
  const { data: items } = catalogus && codes.length
    ? await service.from('finka_catalogus_items').select('soort, code, naam, afbeelding_url').eq('catalogus_id', catalogus.id).in('soort', ['corpus', 'greep', 'model']).in('code', codes)
    : { data: [] }
  const item = (soort: string, code: string | null | undefined) =>
    (items ?? []).find((i) => i.soort === soort && i.code === code) as { naam: string | null; afbeelding_url: string | null } | undefined
  const corpus = item('corpus', v.corpus)
  const greep = item('greep', v.greep)
  const model = item('model', instelling.model)

  const heleKeuken: QuoteHeleKeukenRegel[] = [
    { label: 'Model en front', tekst: [instelling.model, v.front].filter(Boolean).join(', '), img: model?.afbeelding_url ?? null },
    { label: 'Frontkleur', tekst: v.frontkleur ?? '' },
    { label: 'Binnenkant kasten', tekst: corpus?.naam ?? v.corpus ?? '', img: corpus?.afbeelding_url ?? null },
    {
      label: 'Grepen',
      tekst: [greep?.naam ?? v.greep, v.greep_aantal ? `${v.greep_aantal} stuks` : null].filter(Boolean).join(' · '),
      img: greep?.afbeelding_url ?? null,
    },
    { label: 'Lades', tekst: v.lades ?? '' },
    { label: 'Plint', tekst: (v.plint ?? '').replace(/,00\s*mm/, ' mm') },
    { label: 'Zijpanelen', tekst: v.wangen ?? '' },
  ].filter((r) => r.tekst.trim())

  return {
    plattegrond: instelling.plattegrond && plattegrondPad
      ? { ...instelling.plattegrond, afbeelding: getekend.get(plattegrondPad) }
      : instelling.plattegrond,
    kasten: kasten.map((k) => ({
      id: k.id,
      positie: k.positie,
      code: k.code,
      naam: k.data?.naam ?? kastNaam(k.code, k.soort, k.breedte),
      omschrijving: k.omschrijving ?? '',
      soort: k.soort,
      breedte: k.breedte,
      vak: k.vak,
      maten: k.data?.maten ?? {},
      afbeelding: getekend.get(parseProtectedUrl(k.data?.afbeelding)?.path ?? '') ?? uitCatalogus.get(k.code) ?? null,
    })),
    heleKeuken,
  }
}
