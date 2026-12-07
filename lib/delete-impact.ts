// What a delete would actually take with it.
//
// This exists because of a trap in the schema. lib/schema.sql declares
// fuel_entries.vehicle_id and vehicle_services.vehicle_id as
// `on delete cascade`, so deleting one car permanently deletes every fuel
// entry and every service record ever logged against it. Those rows are
// COSTS, so erasing them silently raises the reported profit of every month
// the car ever worked in. The books change and nothing says so.
//
// Other links are `on delete set null`: the row survives but loses what it
// pointed at. A deleted driver leaves their trips in place with no driver, so
// the revenue still counts but it stops belonging to anyone.
//
// The rule here is simple and deliberately strict: a delete that would
// destroy recorded history is refused, and the record is retired instead.
// A delete that would only break links is allowed, but only after saying in
// plain shillings what is about to come loose.

export type DeleteTarget = 'vehicle' | 'driver' | 'contractor' | 'organization' | 'trip' | 'route'

export interface Dependent {
  /** Plural noun for the records, e.g. "fuel entries". */
  label: string
  count: number
  /** Shillings represented by those records; 0 when money is not the point. */
  value: number
  /** How the money reads, so the sentence can say "of recorded costs". */
  kind?: 'cost' | 'revenue' | 'billed'
}

export interface Dependents {
  /** Rows the database would delete along with this one (on delete cascade). */
  destroys?: Dependent[]
  /** Rows that survive but lose this reference (on delete set null). */
  detaches?: Dependent[]
  /** Set when the record itself must not be deleted at all, whatever it links to. */
  hardBlock?: string
}

export interface DeleteVerdict {
  /** False means the server action refuses, not merely warns. */
  allowed: boolean
  severity: 'safe' | 'detaches' | 'destroys'
  /** One line, suitable as a dialog heading or a thrown error message. */
  headline: string
  /** The specifics, one clause per dependent group. */
  detail: string[]
  /** What to do instead, when refusing. */
  instead?: string
  /** True when the user should have to type the name to go ahead. */
  requireTypedName: boolean
}

const RETIRE: Partial<Record<DeleteTarget, string>> = {
  vehicle: 'Set the car to Retired instead. It keeps every fuel entry, service and trip in the books, and stops appearing in dispatch and on the assignment lists.',
  driver: 'Set the driver to Inactive instead. Their trips stay attributed to them and they drop off the assignment lists.',
}

const NOUN: Record<DeleteTarget, string> = {
  vehicle: 'car', driver: 'driver', contractor: 'supplier',
  organization: 'client', trip: 'trip', route: 'route',
}

function kes(n: number): string {
  return `Ksh ${Math.round(n).toLocaleString('en-KE')}`
}

// "1 fuel entry", not "1 fuel entrie".
function singular(label: string): string {
  if (label.endsWith('ies')) return `${label.slice(0, -3)}y`
  if (label.endsWith('ses')) return label.slice(0, -2)
  if (label.endsWith('s')) return label.slice(0, -1)
  return label
}

function phrase(d: Dependent): string {
  const noun = d.count === 1 ? singular(d.label) : d.label
  const money =
    d.value <= 0 ? ''
      : d.kind === 'revenue' ? `, ${kes(d.value)} of fares`
        : d.kind === 'billed' ? `, ${kes(d.value)} billed`
          : `, ${kes(d.value)} of recorded costs`
  return `${d.count.toLocaleString('en-KE')} ${noun}${money}`
}

const some = (list: Dependent[] | undefined): Dependent[] => (list ?? []).filter((d) => d.count > 0)

/**
 * Decide whether a delete may go ahead, and say exactly what it would do.
 * Pure: callers gather the counts, this never touches the database.
 */
export function assessDelete(target: DeleteTarget, name: string, deps: Dependents): DeleteVerdict {
  const noun = NOUN[target]
  const label = name.trim() || `this ${noun}`

  if (deps.hardBlock) {
    return {
      allowed: false, severity: 'destroys', requireTypedName: false,
      headline: `${label} cannot be deleted`, detail: [deps.hardBlock],
    }
  }

  const destroys = some(deps.destroys)
  const detaches = some(deps.detaches)

  // Refuse: the database would delete history along with the record, and the
  // months it belongs to would quietly re-state themselves.
  if (destroys.length > 0) {
    const total = destroys.reduce((sum, d) => sum + d.value, 0)
    // Count the records in one list, then state the money once at the end,
    // rather than repeating "of recorded costs" after every group.
    const counts = destroys
      .map((d) => `${d.count.toLocaleString('en-KE')} ${d.count === 1 ? singular(d.label) : d.label}`)
      .join(' and ')
    return {
      allowed: false,
      severity: 'destroys',
      requireTypedName: false,
      headline: `Deleting ${label} would erase ${counts}${total > 0 ? ` — ${kes(total)} of recorded costs` : ''}`,
      detail: [
        `Those records are deleted with the ${noun}, not kept. They cannot be recovered.`,
        total > 0
          ? `They are costs, so every month this ${noun} worked in would show ${kes(total)} more profit than it really made.`
          : `Every month this ${noun} appears in would re-state itself.`,
        ...(detaches.length ? [`${detaches.map(phrase).join(' and ')} would also lose their ${noun}.`] : []),
      ],
      instead: RETIRE[target] ?? `Keep the ${noun} and stop using it instead of deleting it.`,
    }
  }

  // Allowed, but say what comes loose and make the worst cases deliberate.
  if (detaches.length > 0) {
    const biggest = detaches.reduce((a, b) => (b.count > a.count ? b : a))
    return {
      allowed: true,
      severity: 'detaches',
      requireTypedName: biggest.count >= 20,
      headline: `${detaches.map(phrase).join(' and ')} would lose their ${noun}`,
      detail: [
        `The records stay and the money still counts, but it stops belonging to ${label}.`,
        `Past reports that break figures down by ${noun} will show them as unattributed.`,
        ...(RETIRE[target] ? [RETIRE[target] as string] : []),
      ],
    }
  }

  return {
    allowed: true, severity: 'safe', requireTypedName: false,
    headline: `Delete ${label}?`,
    detail: [`Nothing else in the books refers to this ${noun}.`],
  }
}

/** The whole verdict as one block of text, for a confirm() or a thrown error. */
export function verdictText(v: DeleteVerdict): string {
  return [v.headline, '', ...v.detail, ...(v.instead ? ['', v.instead] : [])].join('\n')
}
