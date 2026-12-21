import { ExternalLink } from 'lucide-react'
import { formatPrice } from '@/lib/appliance-utils'
import { cn } from '@/lib/utils'
import MoneybirdRefreshButton from './MoneybirdRefreshButton'
import { MoneybirdSalesInvoice, SALES_STATE_LABELS, contactName, moneybirdUrl } from '@/lib/moneybird'

const STATE_COLORS: Record<string, string> = {
  paid: 'bg-green-50 text-green-700',
  late: 'bg-red-50 text-red-700',
  reminded: 'bg-red-50 text-red-700',
  uncollectible: 'bg-red-50 text-red-700',
  draft: 'bg-[#F0EDE9] text-[#6B6560]',
}

function formatDate(date: string | null) {
  return date ? new Date(date).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
}

// Verkoopfacturen uit Moneybird waarvan het kenmerk het projectnummer is
// (zie salesInvoicesForProject in src/lib/moneybird.ts). Alleen lezen.
export default function FacturenTab({
  referenceNumber,
  invoices,
  error,
}: {
  referenceNumber: string
  invoices: MoneybirdSalesInvoice[]
  error: string | null
}) {
  if (error) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2.5">{error}</p>
        <MoneybirdRefreshButton />
      </div>
    )
  }

  const counted = invoices.filter((i) => i.state !== 'draft')
  const sum = (key: 'total_price_incl_tax' | 'total_paid' | 'total_unpaid') => counted.reduce((t, i) => t + Number(i[key] ?? 0), 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#6B6560]">
          Verkoopfacturen uit Moneybird met kenmerk <span className="font-medium text-[#1C1B19]">{referenceNumber}</span>.
        </p>
        <MoneybirdRefreshButton />
      </div>

      {!invoices.length ? (
        <div className="bg-white rounded-xl border border-dashed border-[#DDD8D2] py-16 text-center">
          <p className="text-sm text-[#6B6560]">
            Nog geen facturen in Moneybird met kenmerk {referenceNumber}.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: 'Gefactureerd', value: sum('total_price_incl_tax') },
              { label: 'Betaald', value: sum('total_paid') },
              { label: 'Openstaand', value: sum('total_unpaid') },
            ].map((c) => (
              <div key={c.label} className="bg-white rounded-xl border border-[#DDD8D2] px-4 py-3">
                <p className="text-xs text-[#6B6560]">{c.label} (incl. btw)</p>
                <p
                  className={cn(
                    'text-lg font-semibold',
                    c.label === 'Openstaand' && c.value > 0 ? 'text-[#8A6A2E]' : 'text-[#1C1B19]'
                  )}
                >
                  {formatPrice(c.value)}
                </p>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-xl border border-[#DDD8D2] overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="border-b border-[#DDD8D2] bg-[#F7F5F2] text-xs text-[#6B6560]">
                  <th className="text-left font-medium px-3 py-3">Factuur</th>
                  <th className="text-left font-medium px-3 py-3">Datum</th>
                  <th className="text-left font-medium px-3 py-3">Vervaldatum</th>
                  <th className="text-right font-medium px-3 py-3">Bedrag</th>
                  <th className="text-right font-medium px-3 py-3">Openstaand</th>
                  <th className="text-left font-medium px-3 py-3">Status</th>
                  <th className="px-3 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEBE6]">
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-3 py-2.5">
                      <p className="text-[#1C1B19]">{inv.invoice_id ?? 'Concept'}</p>
                      <p className="text-[11px] text-[#9A948D]">{contactName(inv.contact)}</p>
                    </td>
                    <td className="px-3 py-2.5 text-[#6B6560]">{formatDate(inv.invoice_date)}</td>
                    <td className="px-3 py-2.5 text-[#6B6560]">{formatDate(inv.due_date)}</td>
                    <td className="px-3 py-2.5 text-right text-[#1C1B19]">{formatPrice(Number(inv.total_price_incl_tax))}</td>
                    <td className="px-3 py-2.5 text-right text-[#6B6560]">
                      {Number(inv.total_unpaid) ? formatPrice(Number(inv.total_unpaid)) : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={cn('text-xs px-2 py-0.5 rounded-full', STATE_COLORS[inv.state] ?? 'bg-[#FAF3E8] text-[#8A6A2E]')}>
                        {SALES_STATE_LABELS[inv.state] ?? inv.state}
                      </span>
                      {inv.state === 'paid' && inv.paid_at && (
                        <span className="block text-[11px] text-[#9A948D] mt-0.5">op {formatDate(inv.paid_at)}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <a
                        href={moneybirdUrl(`sales_invoices/${inv.id}`)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[#6B6560] hover:text-[#1C1B19]"
                      >
                        Moneybird <ExternalLink size={12} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
