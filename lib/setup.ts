// The order a new system is filled in. On day one the dashboard has nothing to
// show, and a page of zeroes tells the owner nothing about what to do; this
// turns that emptiness into a short, ordered path.
//
// It is pure so the page and the tests agree on when setup is finished.

export interface SetupCounts {
  vehicles: number
  drivers: number
  routes: number
  trips: number
  fuel: number
  wagedDrivers: number   // drivers with a monthly wage recorded
}

export interface SetupStep {
  key: string
  title: string
  detail: string
  href: string
  action: string
  done: boolean
  /** Required before the system can report anything at all. */
  essential: boolean
}

export function setupSteps(counts: SetupCounts): SetupStep[] {
  return [
    {
      key: 'vehicles', title: 'Add your vehicles', essential: true,
      detail: 'Every trip, fuel entry and service is recorded against a vehicle.',
      href: '/vehicles', action: 'Add a vehicle', done: counts.vehicles > 0,
    },
    {
      key: 'drivers', title: 'Add your drivers', essential: true,
      detail: 'Needed to assign jobs and to see who drove what.',
      href: '/drivers', action: 'Add a driver', done: counts.drivers > 0,
    },
    {
      key: 'trips', title: 'Record your first trips', essential: true,
      detail: 'Log them one by one, or import a supplier trip sheet from Excel.',
      href: '/trips', action: 'Add or import trips', done: counts.trips > 0,
    },
    {
      key: 'routes', title: 'Price your common routes', essential: false,
      detail: 'A rate card lets you quote a fare in seconds and shows when a trip was under-charged.',
      href: '/routes', action: 'Set up the rate card', done: counts.routes > 0,
    },
    {
      key: 'fuel', title: 'Record fuel', essential: false,
      detail: 'Fuel is the largest running cost. Import an M-Pesa statement rather than typing it.',
      href: '/fuel', action: 'Record fuel', done: counts.fuel > 0,
    },
    {
      key: 'wages', title: 'Set driver wages', essential: false,
      detail: 'Until wages are recorded, profit is shown before them and reads higher than it is.',
      href: '/drivers', action: 'Set wages', done: counts.wagedDrivers > 0,
    },
  ]
}

export interface SetupState {
  steps: SetupStep[]
  done: number
  total: number
  /** Nothing has been entered at all: the very first visit. */
  untouched: boolean
  /** Show the guide: the essentials are not all in place yet. */
  show: boolean
  /** The step to do next, or null when every step is done. */
  next: SetupStep | null
}

export function setupState(counts: SetupCounts): SetupState {
  const steps = setupSteps(counts)
  const done = steps.filter((step) => step.done).length
  return {
    steps,
    done,
    total: steps.length,
    untouched: done === 0,
    // Once the essentials are in, the business is running and the guide gets
    // out of the way, even if the optional steps were skipped.
    show: steps.some((step) => step.essential && !step.done),
    next: steps.find((step) => !step.done) ?? null,
  }
}
