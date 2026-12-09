import { redirect } from 'next/navigation'
import Letterhead from '@/components/Letterhead'
import PrintButton from '@/components/PrintButton'
import PrintSheet from '@/components/PrintSheet'
import { PageHeader } from '@/components/ui'
import { requireProfile, canSeeFinance } from '@/lib/auth'
import { getCompany, listTrips, listFuel, listServices, listExpenses, listVehicles } from '@/lib/db'
import { MONTH_NAMES, monthRange } from '@/lib/format'
import { isEarnedTrip, periodPL } from '@/lib/finance'
import { comparePeriods, profitBridge } from '@/lib/compare'
import { resolveReportPeriod, baselineFor, isBaseline, type Baseline } from '@/lib/report-period'
import { nairobiToday } from '@/lib/nairobi-date'
import ReportControls from './ReportControls'
import ComparisonTable from './ComparisonTable'
import ProfitBridge from './ProfitBridge'
import ReportsView, { type MonthRow } from './ReportsView'
import './reports.css'

export const dynamic = 'force-dynamic'

// The trend that gives the compared period its context.
const TREND_MONTHS = 6

export default async function ReportsPage({
  searchParams,
}: { searchParams: Promise<{ span?: string; y?: string; m?: string; from?: string; to?: string; b?: string }> }) {
  const profile = await requireProfile()
  if (!canSeeFinance(profile.role)) redirect('/trips')

  const sp = await searchParams
  const today = nairobiToday()
  const period = resolveReportPeriod(sp, today)
  const baselineKind: Baseline = isBaseline(sp.b) ? sp.b : 'previous'
  const baselinePeriod = baselineFor(period, baselineKind)

  // One fetch wide enough for both periods and the trend behind them, so the
  // comparison and the chart can never be drawn from different reads.
  const trendMonths = lastMonths(period.end, TREND_MONTHS)
  const start = min(baselinePeriod.start, monthRange(trendMonths[0].year, trendMonths[0].month).start)
  const end = max(period.end, baselinePeriod.end)

  const [trips, fuel, services, expenses, vehicles, company] = await Promise.all([
    listTrips(start, end), listFuel(start, end), listServices(), listExpenses(start, end), listVehicles(),
    getCompany(),
  ])
  const input = { trips, fuel, expenses, services, vehicles }

  const comparison = comparePeriods(input, period, baselinePeriod, today)
  const bridge = profitBridge(comparison)

  const months: MonthRow[] = trendMonths.map(({ year, month }) => {
    const ym = `${year}-${String(month + 1).padStart(2, '0')}`
    const pl = periodPL(input, [ym])
    return {
      ym,
      label: `${MONTH_NAMES[month].slice(0, 3)} ${String(year).slice(2)}`,
      revenue: pl.revenue,
      fuel: pl.fuel,
      service: pl.servicing,
      expenses: pl.wages + pl.otherExpenses,
      express: pl.express,
      profit: pl.net,
      margin: pl.margin,
      index: pl.netRevenue > 0 ? pl.fuel / pl.netRevenue : 0,
      trips: trips.filter((t) => isEarnedTrip(t) && t.trip_date.slice(0, 7) === ym).length,
    }
  })

  const documentTitle = `Report: ${period.label}`

  return (
    <PrintSheet company={company} document={documentTitle} period={`compared with ${baselinePeriod.label}`}>
      <PageHeader
        title="Reports"
        subtitle={`${period.label} compared with ${baselinePeriod.label}`}
        action={<PrintButton />}
        className="no-print"
      />
      {/* Printed, this is a document rather than a screen, so it gets the
          letterhead that the screen header already provides. */}
      <div className="print-only">
        <Letterhead company={company} title={documentTitle} subtitle={`compared with ${baselinePeriod.label}`} />
      </div>

      <ReportControls period={period} baseline={baselineKind} today={today} />

      {comparison.caveats.length > 0 && (
        <div className="cmp-caveats">
          <h2>Before reading these figures</h2>
          <ul>
            {comparison.caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}
          </ul>
        </div>
      )}

      <ComparisonTable comparison={comparison} />
      <ProfitBridge bridge={bridge} />

      <ReportsView months={months} costsComplete={comparison.current.costsComplete} />
    </PrintSheet>
  )
}

// The TREND_MONTHS months ending with the one the period ends in.
function lastMonths(end: string, count: number): { year: number; month: number }[] {
  const year = Number(end.slice(0, 4))
  const month = Number(end.slice(5, 7)) - 1
  const out: { year: number; month: number }[] = []
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - i, 1))
    out.push({ year: d.getUTCFullYear(), month: d.getUTCMonth() })
  }
  return out
}

const min = (a: string, b: string) => (a <= b ? a : b)
const max = (a: string, b: string) => (a >= b ? a : b)
