import { kes } from '@/lib/format'
import type { ProfitBridge as Bridge } from '@/lib/compare'

/**
 * What moved the result, biggest cause first.
 *
 * The comparison table answers "did this line go up or down". This answers
 * the question that actually gets asked when the figure is bad: "we made less
 * last month — what happened?" Reading that off the table means holding six
 * movements in your head and getting the signs right on five of them, which
 * is exactly the arithmetic nobody should be doing by hand.
 *
 * The bars are decorative and hidden from assistive technology: every number
 * they encode is in the row beside them, so a screen reader reads the account
 * in full and in order without them. The sentence above the table carries the
 * conclusion, so it does not have to be inferred from the shape at all.
 */
export default function ProfitBridge({ bridge }: { bridge: Bridge }) {
  if (!bridge.comparable) {
    return (
      <section className="pb" aria-labelledby="pb-title">
        <h3 id="pb-title">What moved the result</h3>
        <p className="pb-withheld">{bridge.reason}</p>
      </section>
    )
  }

  const { change, drivers, from, to } = bridge
  const biggest = drivers[0]
  const rose = change > 0

  return (
    <section className="pb" aria-labelledby="pb-title">
      <h3 id="pb-title">What moved the result</h3>

      <p className="pb-lead">
        {change === 0 ? (
          <>The result came out the same both times, at {kes(to)}.</>
        ) : (
          <>
            The result {rose ? 'rose' : 'fell'} by{' '}
            <b className="pb-headline" data-good={rose ? 'true' : 'false'}>{kes(Math.abs(change))}</b>, from{' '}
            {kes(from)} to {kes(to)}.
            {biggest && Math.abs(biggest.effect) > 0 && (
              <>
                {' '}The largest single cause was {biggest.short},{' '}
                {biggest.movement > 0 ? 'up' : 'down'} {kes(Math.abs(biggest.movement))}, which{' '}
                {biggest.effect > 0 ? 'added' : 'took'} {kes(Math.abs(biggest.effect))}{' '}
                {biggest.effect > 0 ? 'to' : 'off'} the result.
              </>
            )}
          </>
        )}
      </p>

      <table className="pb-table">
        <caption className="dt-caption">
          Each line&rsquo;s effect on the result, largest first. The effects add up to the whole movement.
        </caption>
        <thead>
          <tr>
            <th scope="col">Line</th>
            <th scope="col" className="pb-num">Its own change</th>
            <th scope="col" className="pb-bar-col">Effect on the result</th>
            <th scope="col" className="pb-num">Effect</th>
          </tr>
        </thead>
        <tbody>
          {drivers.map((driver) => {
            const helped = driver.effect > 0
            return (
              <tr key={driver.key}>
                <th scope="row">{driver.label}</th>
                <td className="pb-num">
                  {driver.movement === 0
                    ? <span className="pb-flat">no change</span>
                    : `${driver.movement > 0 ? '+' : '−'}${kes(Math.abs(driver.movement))}`}
                </td>
                {/* Two half-width tracks from a shared centre line, so helped
                    and hurt read apart at a glance rather than by colour
                    alone. Hidden from screen readers: the Effect column
                    beside it is the same information, exactly. */}
                <td className="pb-bar-col" aria-hidden="true">
                  <span className="pb-track">
                    <span className="pb-half pb-half-left">
                      {!helped && driver.effect !== 0 && (
                        <span className="pb-fill" data-good="false" style={{ width: `${driver.weight * 100}%` }} />
                      )}
                    </span>
                    <span className="pb-axis" />
                    <span className="pb-half pb-half-right">
                      {helped && (
                        <span className="pb-fill" data-good="true" style={{ width: `${driver.weight * 100}%` }} />
                      )}
                    </span>
                  </span>
                </td>
                <td className="pb-num">
                  {driver.effect === 0 ? (
                    <span className="pb-flat">nothing</span>
                  ) : (
                    <span className="pb-effect" data-good={helped ? 'true' : 'false'}>
                      {helped ? 'added' : 'took off'} {kes(Math.abs(driver.effect))}
                    </span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Movement in the result</th>
            <td />
            <td aria-hidden="true" />
            <td className="pb-num">
              <b>{change === 0 ? 'no change' : `${change > 0 ? '+' : '−'}${kes(Math.abs(change))}`}</b>
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  )
}
