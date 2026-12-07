import Link from 'next/link'
import { redirect } from 'next/navigation'
import { PageHeader } from '@/components/ui'
import Letterhead from '@/components/Letterhead'
import PrintSheet from '@/components/PrintSheet'
import { requireProfile, canSeeFinance } from '@/lib/auth'
import {
  getCompany, listContractors, listDrivers, listExpenses, listFuel,
  listInvoices, listServices, listTrips, listVehicles,
} from '@/lib/db'
import { buildAccountsPack } from '@/lib/accounts-pack'
import { kes } from '@/lib/format'
import { nairobiToday } from '@/lib/nairobi-date'
import PackActions from './PackActions'
import PeriodPicker from './PeriodPicker'
import { resolvePackPeriod } from '@/lib/pack-period'
import './pack.css'

export const dynamic = 'force-dynamic'

export default async function AccountsPackPage({ searchParams }: {
  searchParams: Promise<{ y?: string; m?: string; span?: string }>
}) {
  const profile = await requireProfile()
  if (!canSeeFinance(profile.role)) redirect('/workday')

  const sp = await searchParams
  const today = nairobiToday()
  const period = resolvePackPeriod(sp, today)

  const [trips, fuel, services, expenses, vehicles, contractors, drivers, invoices, company] = await Promise.all([
    listTrips(period.start, period.end), listFuel(period.start, period.end), listServices(),
    listExpenses(period.start, period.end), listVehicles(), listContractors(), listDrivers(),
    listInvoices(), getCompany(),
  ])

  const pack = buildAccountsPack(
    { trips, fuel, services, expenses, vehicles, contractors, drivers, invoices, today },
    period,
  )

  const resultLabel = pack.pl.wages > 0 ? 'Result after recorded costs' : 'Result before unrecorded wages'
  const marginPct = pack.pl.netRevenue > 0 ? (pack.pl.net / pack.pl.netRevenue) * 100 : null

  return (
    <PrintSheet company={company} document="Accounts pack" period={period.label}>
      <div className="pack-page">
      <PageHeader
        title="Accounts pack"
        subtitle="The profit statement, its supporting schedules and what is still missing — ready to hand over"
        action={<div className="pack-head-actions">
          <PeriodPicker span={period.span} year={period.year} month={period.month} />
          <PackActions start={period.start} end={period.end} label={period.label} />
        </div>}
        className="no-print"
      />

      <div className="paper">
        <Letterhead company={company} title="Accounts pack" subtitle={period.label} />

        {/* The declaration goes first. A pack that buries its own gaps on the
            last page is how an overstated profit gets handed in. */}
        <section className="pack-declaration" data-complete={pack.declaration.settled || undefined} aria-labelledby="pack-dec">
          <h2 id="pack-dec">
            {pack.declaration.settled
              ? 'These figures are complete as far as the system can tell'
              : 'Read this before relying on these figures'}
          </h2>
          {pack.declaration.lines.map((line) => <p key={line}>{line}</p>)}
        </section>

        {!pack.reconciles && (
          <section className="pack-broken" role="alert">
            <strong>A schedule below does not agree with the profit statement.</strong>
            <p>This should never happen. Do not hand this pack over — report it.</p>
          </section>
        )}

        {/* ---- The profit statement ---- */}
        <section className="pack-pl" aria-labelledby="pack-pl-h">
          <h2 id="pack-pl-h" className="pack-h">Profit and loss</h2>
          <table className="pack-table pack-table-pl">
            <tbody>
              <tr><th scope="row">Transport revenue (gross billings)</th><td>{kes(pack.pl.revenue)}</td></tr>
              <tr className="pack-sub"><th scope="row">Less expressway tolls re-charged at cost</th><td>({kes(pack.pl.express)})</td></tr>
              <tr className="pack-rule"><th scope="row">Transport revenue after tolls</th><td>{kes(pack.pl.netRevenue)}</td></tr>
            </tbody>
            <tbody>
              <tr className="pack-group"><th scope="row" colSpan={2}>Operating costs</th></tr>
              <tr className="pack-sub"><th scope="row">Fuel</th><td>{kes(pack.pl.fuel)}</td></tr>
              <tr className="pack-sub"><th scope="row">Vehicle hire</th><td>{kes(pack.pl.hire)}</td></tr>
              <tr className="pack-sub"><th scope="row">Servicing and repairs</th><td>{kes(pack.pl.servicing)}</td></tr>
              <tr className="pack-sub"><th scope="row">Driver wages</th><td>{kes(pack.pl.wages)}</td></tr>
              <tr className="pack-sub"><th scope="row">Other operating costs</th><td>{kes(pack.pl.otherExpenses)}</td></tr>
              <tr className="pack-rule"><th scope="row">Total recorded costs</th><td>{kes(pack.pl.costs)}</td></tr>
            </tbody>
            <tbody>
              <tr className="pack-net" data-negative={pack.pl.net < 0 || undefined}>
                <th scope="row">{resultLabel}</th>
                <td>{kes(pack.pl.net)}</td>
              </tr>
              {marginPct !== null && (
                <tr className="pack-sub"><th scope="row">Margin on revenue after tolls</th><td>{marginPct.toFixed(1)}%</td></tr>
              )}
            </tbody>
          </table>
          <p className="pack-caveat">
            This is a result after the costs entered into the system. It is not an attested accounting net profit.
          </p>
        </section>

        {/* ---- Schedules ---- */}
        {pack.schedules.map((schedule) => (
          <section key={schedule.key} className="pack-schedule" aria-labelledby={`sch-${schedule.key}`}>
            <h2 id={`sch-${schedule.key}`} className="pack-h">{schedule.title}</h2>
            <p className="pack-note">{schedule.note}</p>
            {schedule.rows.length === 0 ? (
              <p className="pack-empty">Nothing recorded in this period.</p>
            ) : (
              <table className="pack-table">
                <thead>
                  <tr>
                    <th scope="col">{schedule.rowHeading}</th>
                    <th scope="col">Detail</th>
                    {schedule.columns.count && <th scope="col" className="pack-num">{schedule.columns.count}</th>}
                    <th scope="col" className="pack-num">{schedule.columns.amount}</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.rows.map((row, index) => (
                    <tr key={`${row.label}-${index}`}>
                      <th scope="row">{row.label}</th>
                      <td className="pack-detail">{row.detail ?? ''}</td>
                      {schedule.columns.count && <td className="pack-num">{row.count ?? ''}</td>}
                      <td className="pack-num">{kes(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td />
                    {schedule.columns.count && <td />}
                    <td className="pack-num">{kes(schedule.total)}</td>
                  </tr>
                </tfoot>
              </table>
            )}
            {/* The schedule proves itself rather than asking to be trusted. */}
            <p className="pack-tie" data-ok={schedule.tie.ok || undefined}>
              {schedule.tie.ok
                ? `Agrees to “${schedule.tie.line}” in the profit statement (${kes(schedule.tie.expected)}).`
                : `Does not agree with “${schedule.tie.line}”: the profit statement says ${kes(schedule.tie.expected)}, a difference of ${kes(schedule.tie.difference)}.`}
            </p>
          </section>
        ))}

        {/* ---- Receivables ---- */}
        <section className="pack-schedule" aria-labelledby="sch-owed">
          <h2 id="sch-owed" className="pack-h">Money owed at {period.span === 'month' ? 'month end' : 'period end'}</h2>
          <p className="pack-note">A balance outstanding, not income for the period. Unpaid invoices only.</p>
          {pack.receivables.rows.length === 0 ? (
            <p className="pack-empty">Nothing outstanding.</p>
          ) : (
            <table className="pack-table">
              <thead>
                <tr><th scope="col">Supplier</th><th scope="col">Code</th><th scope="col" className="pack-num">Invoices</th><th scope="col" className="pack-num">Still owed</th></tr>
              </thead>
              <tbody>
                {pack.receivables.rows.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="pack-detail">{row.detail ?? ''}</td>
                    <td className="pack-num">{row.count ?? ''}</td>
                    <td className="pack-num">{kes(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><th scope="row">Total owed</th><td /><td /><td className="pack-num">{kes(pack.receivables.total)}</td></tr>
              </tfoot>
            </table>
          )}
          {pack.receivables.total > 0 && (
            <p className="pack-note">
              {kes(pack.receivables.overdue)} of this is past its due date; {kes(pack.receivables.current)} is not yet due.
            </p>
          )}
        </section>

        {/* ---- Outstanding checks ---- */}
        {pack.declaration.checks.length > 0 && (
          <section className="pack-schedule" aria-labelledby="sch-checks">
            <h2 id="sch-checks" className="pack-h">Outstanding record checks</h2>
            <p className="pack-note">From Month close. A failing check means a figure above is wrong or missing; the rest are worth a look but do not change the figures.</p>
            <ul className="pack-checks">
              {pack.declaration.checks.map((check) => (
                <li key={check.key + check.title} data-state={check.state}>
                  <strong>{check.title}</strong>
                  <span>{check.detail}</span>
                  <Link href={check.href} className="no-print">{check.action} →</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="pack-foot">
          {company.name}
          {company.location ? ` · ${company.location}` : ''}
          {' · '}Prepared {new Date().toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })}
          {' · '}Covers {period.label}
        </footer>
      </div>
      </div>
    </PrintSheet>
  )
}
