'use server'

import { updateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isStaffUser } from '@/lib/portal'

// Knop "Vernieuwen" bij Moneybird-gegevens: de 5 minuten cache meteen weggooien.
export async function refreshMoneybird() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || !(await isStaffUser(user.id))) return
  updateTag('moneybird')
}
