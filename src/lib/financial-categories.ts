import { CostCategoryKey } from '@/lib/types'

// Zelfde 10 categorieën als de kostprijs-opbouw in Offerte, gegroepeerd in
// "Inkoop" (materiaal/product) en "Diensten" — zelfde indeling als het
// financiële sjabloon dat FINKA al gebruikte.
export const GROUPS: { label: string; categories: CostCategoryKey[] }[] = [
  { label: 'Inkoop', categories: ['keukenkastjes', 'apparatuur', 'werkblad', 'accessoires', 'maatwerk'] },
  { label: 'Diensten', categories: ['inmeten', 'opslag', 'levering', 'installatie', 'service'] },
]

export const CATEGORY_LABELS: Record<CostCategoryKey, string> = {
  keukenkastjes: 'Keukenkastjes',
  apparatuur: 'Apparatuur',
  werkblad: 'Aanrechtblad',
  accessoires: 'Accessoires',
  maatwerk: 'Maatwerk',
  inmeten: 'Inmeten',
  opslag: 'Opslag',
  levering: 'Levering/transport',
  installatie: 'Installatie/montage',
  service: 'Service',
}
