import Link from 'next/link'
import BrandLogo from '@/components/BrandLogo'
import '@/components/failure.css'

export default function NotFound() {
  return (
    <main className="fail">
      <div className="fail-card">
        <BrandLogo height={34} />
        <h1>That page does not exist</h1>
        <p>
          The link may be out of date, or the record it pointed at may have been deleted. Nothing is
          wrong with the system.
        </p>
        <div className="fail-actions">
          <Link className="btn-primary" href="/workday">Today&rsquo;s work</Link>
          <Link className="btn-ghost" href="/trips">Trips</Link>
        </div>
      </div>
    </main>
  )
}
