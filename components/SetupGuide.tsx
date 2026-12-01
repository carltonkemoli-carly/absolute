import Link from 'next/link'
import type { SetupState } from '@/lib/setup'

// The first thing the owner sees while the system is still empty: what to do,
// in order, with the next step open and the rest waiting. It disappears on its
// own once the essentials are in place.
export default function SetupGuide({ state }: { state: SetupState }) {
  const pct = Math.round((state.done / state.total) * 100)
  return (
    <section className="setup card m-rise" aria-labelledby="setup-title">
      <header className="setup-head">
        <div>
          <p className="setup-kicker">{state.untouched ? 'Welcome' : 'Setting up'}</p>
          <h2 id="setup-title">{state.untouched ? 'Let’s get your records started' : 'A few things left to set up'}</h2>
          <p className="setup-lead">
            {state.untouched
              ? 'Nothing is recorded yet. Work down this list and the dashboard fills itself in.'
              : `${state.done} of ${state.total} done. The figures get more complete with each one.`}
          </p>
        </div>
        <div className="setup-progress" role="img" aria-label={`${state.done} of ${state.total} steps done`}>
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15.5" className="setup-track" />
            <circle cx="18" cy="18" r="15.5" className="setup-fill" style={{ strokeDasharray: `${pct * 0.974} 100` }} />
          </svg>
          <strong>{state.done}<small>/{state.total}</small></strong>
        </div>
      </header>

      <ol className="setup-steps m-stagger">
        {state.steps.map((step, index) => {
          const isNext = state.next?.key === step.key
          return (
            <li key={step.key} data-done={step.done || undefined} data-next={isNext || undefined}>
              <span className="setup-num" aria-hidden="true">{step.done ? '✓' : index + 1}</span>
              <div className="setup-text">
                <strong>{step.title}{!step.essential && !step.done && <em> · optional</em>}</strong>
                <p>{step.detail}</p>
              </div>
              {step.done
                ? <span className="setup-state">Done</span>
                : <Link href={step.href} className={isNext ? 'btn-primary setup-go' : 'btn-ghost setup-go'}>{step.action}</Link>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
