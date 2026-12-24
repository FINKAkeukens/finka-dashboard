import 'server-only'
import type { createServiceClient } from '@/lib/supabase/service'

type Service = ReturnType<typeof createServiceClient>

// Kastcode zoals de catalogus hem kent: zonder aanslag (" R"/" L").
const zonderAanslag = (code: string) => code.toUpperCase().trim().replace(/\s+[RL]$/, '')

// Tekeningen uit de actieve catalogus (uitgeknipt bij het inlezen, zie
// kastBlokken in src/lib/catalogus/parse.ts) per kastcode. Probeert ook de
// variant met/zonder D ervoor (DU6-… ↔ U6-…) en, als die niet bestaat, de
// code zonder diepte-achtervoegsel (U6-060ZIA-5 = 455 mm diep → U6-060ZIA):
// de tekening is dezelfde kast.
export async function kastAfbeeldingenUitCatalogus(service: Service, codes: string[]): Promise<Map<string, string>> {
  const uit = new Map<string, string>()
  if (!codes.length) return uit
  const varianten = (code: string) => {
    const c = zonderAanslag(code)
    const metD = (x: string) => [x, x.startsWith('D') ? x.slice(1) : `D${x}`]
    // -4 = 340, -5 = 455, -7 = 705 mm diep (zie diepteVanCode).
    const zonderDiepte = c.replace(/-[457]$/, '')
    return [...metD(c), ...(zonderDiepte !== c ? metD(zonderDiepte) : [])]
  }
  const { data: catalogus } = await service.from('finka_catalogi').select('id').eq('actief', true).maybeSingle()
  if (!catalogus) return uit
  const { data } = await service
    .from('finka_catalogus_items')
    .select('code, afbeelding_url')
    .eq('catalogus_id', catalogus.id)
    .eq('soort', 'kast')
    .in('code', [...new Set(codes.flatMap(varianten))])
    .not('afbeelding_url', 'is', null)
  const perCode = new Map((data ?? []).map((i) => [i.code as string, i.afbeelding_url as string]))
  for (const code of codes) {
    const url = varianten(code).map((v) => perCode.get(v)).find(Boolean)
    if (url) uit.set(code, url)
  }
  return uit
}
