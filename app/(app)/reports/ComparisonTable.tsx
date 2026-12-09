import { kes } from '@/lib/format'
import type { Comparison, LineChange } from '@/lib/compare'

/**
 * The P&L of one period beside another, line by line.
 *
 * Two rules it does not break:
 *   - A line the engine marks not comparable shows both figures and no change.
 *     Showing a difference between a whole month of hire and nine days of
 *     fares would be a wrong number, and a wrong number is worse than a blank.
 *   - Direction and goodness are different things. Fuel up is a rise and bad
 *     news; the result up is a rise and good news. Colour follows the news,
 *     the arrow follows the direction, and the words say which.
 */
export default function ComparisonTable({ comparison }: { comparison: Comparison }) {
  const { period, baselinePeriod, lines, likeForLike } = comparison

  return (
    <div
      className="cmp"
      tabIndex={0}
      role="region"
      aria-label={`${period.label} compared with ${baselinePeriod.label}`}
    >
      <table className="cmp-table">
        <caption className="dt-caption">
          {period.label} compared with {baselinePeriod.label}
          {likeForLike.applied ? `, both measured over their first ${likeForLike.elapsedDays} days` : ''}
        </caption>
        <thead>
          <tr>
            <th scope="col">Line</th>
            <th scope="col" className="cmp-num">{period.label}</th>
            <th scope="col" className="cmp-num">{baselinePeriod.label}</th>
            <th scope="col" className="cmp-num">Change</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => <Row key={line.key} line={line} />)}
        </tbody>
      </table>
    </div>
  )
}

function Row({ line }: { line: LineChange }) {
  const { current, baseline, change, percent, comparable, risingIsGood } = line
  // A line that did not move either way is neither good nor bad news.
  const flat = change === 0
  const good = flat ? null : (change > 0) === risingIsGood

  return (
    <tr data-emphasis={line.key === 'net' || line.key === 'netRevenue' ? 'true' : undefined}>
      <th scope="row">
        {line.label}
        {!comparable && <small className="cmp-note">{line.note}</small>}
      </th>
      <td className="cmp-num">{kes(current)}</td>
      <td className="cmp-num">{kes(baseline)}</td>
      <td className="cmp-num">
        {!comparable ? (
          <span className="cmp-blank" title={line.note}>not comparable yet</span>
        ) : flat ? (
          <span className="cmp-flat">no change</span>
        ) : (
          <span className="cmp-change" data-good={good ? 'true' : 'false'}>
            {/* The arrow is the direction; the colour is whether that is good
                news. They disagree on every cost line, which is the point. */}
            <span aria-hidden="true">{change > 0 ? '▲' : '▼'}</span>
            {' '}{kes(Math.abs(change))}
            {percent !== null && <small>{' '}{(Math.abs(percent) * 100).toFixed(1)}%</small>}
          </span>
        )}
      </td>
    </tr>
  )
}
