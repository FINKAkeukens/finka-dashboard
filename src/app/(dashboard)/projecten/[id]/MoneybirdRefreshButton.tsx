'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { refreshMoneybird } from './moneybird-actions'

// Haalt de Moneybird-gegevens meteen opnieuw op i.p.v. te wachten op de
// 5 minuten cache of een webhook.
export default function MoneybirdRefreshButton({ className }: { className?: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await refreshMoneybird()
          router.refresh()
        })
      }
      className={cn('inline-flex items-center gap-1.5 text-xs text-[#6B6560] hover:text-[#1C1B19] disabled:opacity-50', className)}
    >
      <RefreshCw size={12} className={pending ? 'animate-spin' : ''} />
      {pending ? 'Vernieuwen...' : 'Vernieuwen'}
    </button>
  )
}
