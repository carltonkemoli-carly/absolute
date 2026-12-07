'use server'

import { requireFinance } from '@/lib/auth'
import { getCompany, listContractors, listDrivers, listExpenses, listFuel, listInvoices, listServices, listTrips, listVehicles } from '@/lib/db'
import { buildAccountsPack } from '@/lib/accounts-pack'
import { packWorkbook } from '@/lib/pack-workbook'
import { nairobiToday, isCalendarDate } from '@/lib/nairobi-date'

// Builds the workbook on the server and hands back bytes. Base64 rather than a
// route handler so the whole thing stays behind requireFinance with no new
// public URL to guess.
export async function packWorkbookAction(start: string, end: string, label: string)
  : Promise<{ filename: string; base64: string } | { error: string }> {
  await requireFinance()
  if (!isCalendarDate(start) || !isCalendarDate(end) || end < start) {
    return { error: 'That period is not a valid range.' }
  }

  const [trips, fuel, services, expenses, vehicles, contractors, drivers, invoices, company] = await Promise.all([
    listTrips(start, end), listFuel(start, end), listServices(), listExpenses(start, end),
    listVehicles(), listContractors(), listDrivers(), listInvoices(), getCompany(),
  ])

  const pack = buildAccountsPack(
    { trips, fuel, services, expenses, vehicles, contractors, drivers, invoices, today: nairobiToday() },
    { label, start, end },
  )
  const buffer = await packWorkbook(pack, company.name)
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return { filename: `accounts-pack-${slug || start}.xlsx`, base64: buffer.toString('base64') }
}
