'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { CostCategoryKey } from '@/lib/types'
import { CATEGORY_LABELS, GROUPS } from '@/lib/financial-categories'

// Standaard kostenonderdeel van een leverancier: een inkoopfactuur uit
// Moneybird van deze leverancier staat in Financieel alvast bij dit onderdeel.
export default function SupplierCostCategorySelect({ supplierId, value }: { supplierId: string; value: CostCategoryKey | null }) {
  const supabase = createClient()
  const [category, setCategory] = useState(value ?? '')
  const [state, setState] = useState<'idle' | 'saved' | 'error'>('idle')

  async function save(next: string) {
    setCategory(next)
    const { error } = await supabase
      .from('finka_suppliers')
      .update({ default_cost_category: next || null })
      .eq('id', supplierId)
    setState(error ? 'error' : 'saved')
    if (!error) setTimeout(() => setState('idle'), 1500)
  }

  return (
    <span className="inline-flex items-center gap-2">
      <select
        aria-label="Standaard kostenonderdeel"
        value={category}
        onChange={(e) => save(e.target.value)}
        className="h-8 w-44 px-2 text-sm bg-white border border-[#DDD8D2] rounded-lg focus:outline-none focus:border-[#1C1B19]"
      >
        <option value="">—</option>
        {GROUPS.flatMap((g) => g.categories).map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABELS[c]}
          </option>
        ))}
      </select>
      {state === 'saved' && <span className="text-xs text-green-600">Opgeslagen</span>}
      {state === 'error' && <span className="text-xs text-red-600">Niet opgeslagen</span>}
    </span>
  )
}
