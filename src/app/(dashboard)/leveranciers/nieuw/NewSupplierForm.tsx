'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { CostCategoryKey } from '@/lib/types'
import { CATEGORY_LABELS, GROUPS } from '@/lib/financial-categories'
import type { MoneybirdSupplier } from '@/lib/moneybird'

const OTHER = '__anders__'

// Nieuwe leverancier: kiezen uit de leveranciers in Moneybird (vult naam,
// e-mail en telefoon alvast in) of een andere naam typen.
export default function NewSupplierForm({
  suppliers,
  suppliersError,
}: {
  suppliers: MoneybirdSupplier[]
  suppliersError: string | null
}) {
  const router = useRouter()
  const supabase = createClient()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [pick, setPick] = useState(suppliers.length ? '' : OTHER)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [category, setCategory] = useState<CostCategoryKey | ''>('')

  function choose(id: string) {
    setPick(id)
    const s = suppliers.find((x) => x.id === id)
    setName(s?.name ?? '')
    setEmail(s?.email ?? '')
    setPhone(s?.phone ?? '')
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const form = new FormData(e.currentTarget)

    const { data, error } = await supabase
      .from('finka_suppliers')
      .insert({
        name: name.trim(),
        email: email.trim() || null,
        phone: phone.trim() || null,
        notes: (form.get('notes') as string) || null,
        default_cost_category: category || null,
      })
      .select()
      .single()

    if (error) {
      setError('Er ging iets mis: ' + error.message)
      setLoading(false)
    } else {
      router.push(`/leveranciers/${data.id}`)
    }
  }

  return (
    <div className="p-4 md:p-8 max-w-2xl">
      <Link href="/leveranciers" className="flex items-center gap-1.5 text-sm text-[#6B6560] hover:text-[#1C1B19] mb-6">
        <ArrowLeft size={14} />
        Terug naar leveranciers
      </Link>

      <h1 className="text-2xl font-semibold text-[#1C1B19] mb-6">Nieuwe leverancier</h1>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-[#DDD8D2] p-6 space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="moneybird">Leverancier uit Moneybird</Label>
          <select
            id="moneybird"
            value={pick}
            onChange={(e) => choose(e.target.value)}
            className="w-full h-10 px-3 text-sm bg-white border border-[#DDD8D2] rounded-lg focus:outline-none focus:border-[#1C1B19]"
          >
            <option value="" disabled>
              Kies een leverancier…
            </option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value={OTHER}>Andere leverancier (niet in Moneybird)</option>
          </select>
          {suppliersError && <p className="text-xs text-[#9A948D]">{suppliersError}</p>}
        </div>

        {pick && (
          <div className="space-y-1.5">
            <Label htmlFor="name">Naam *</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus={pick === OTHER} />
            {pick !== OTHER && (
              <p className="text-xs text-[#9A948D]">
                Mag korter, bijv. &ldquo;Cebin&rdquo; i.p.v. &ldquo;Cébin B.V.&rdquo; — zolang de naam in de Moneybird-naam voorkomt, blijft de koppeling werken.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">E-mailadres</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">Telefoon</Label>
            <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="category">Standaard kostenonderdeel</Label>
          <select
            id="category"
            value={category}
            onChange={(e) => setCategory(e.target.value as CostCategoryKey | '')}
            className="w-full h-10 px-3 text-sm bg-white border border-[#DDD8D2] rounded-lg focus:outline-none focus:border-[#1C1B19]"
          >
            <option value="">—</option>
            {GROUPS.flatMap((g) => g.categories).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <p className="text-xs text-[#9A948D]">Een inkoopfactuur van deze leverancier staat in Financieel dan alvast bij dit onderdeel.</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="notes">Aantekeningen</Label>
          <textarea
            id="notes"
            name="notes"
            rows={3}
            className="w-full px-3 py-2 text-sm bg-white border border-[#DDD8D2] rounded-lg focus:outline-none focus:border-[#1C1B19] resize-none"
            placeholder="Bijv. afspraken, contactpersoon, bijzonderheden..."
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex gap-3 pt-2">
          <Button type="submit" disabled={loading || !name.trim()}>
            {loading ? 'Opslaan...' : 'Leverancier opslaan'}
          </Button>
          <Link href="/leveranciers">
            <Button type="button" variant="outline">Annuleren</Button>
          </Link>
        </div>
      </form>
    </div>
  )
}
