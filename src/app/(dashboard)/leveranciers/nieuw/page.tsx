export const dynamic = 'force-dynamic'

import { createClient } from '@/lib/supabase/server'
import { MoneybirdSupplier, moneybirdConfigured, purchaseSuppliers, supplierForMoneybirdName } from '@/lib/moneybird'
import NewSupplierForm from './NewSupplierForm'

export default async function NieuweLeverancierPage() {
  const supabase = await createClient()
  const { data: existing } = await supabase.from('finka_suppliers').select('name')
  let suppliers: MoneybirdSupplier[] = []
  let error: string | null = null
  if (!moneybirdConfigured()) error = 'Moneybird is niet gekoppeld; typ de naam zelf.'
  else {
    try {
      // Leveranciers die al in de lijst staan (op naam gekoppeld) niet nog eens tonen.
      const known = (existing ?? []) as { name: string }[]
      suppliers = (await purchaseSuppliers()).filter((s) => !supplierForMoneybirdName(s.name, known))
    } catch {
      error = 'Moneybird kon niet worden bereikt; typ de naam zelf.'
    }
  }
  return <NewSupplierForm suppliers={suppliers} suppliersError={error} />
}
