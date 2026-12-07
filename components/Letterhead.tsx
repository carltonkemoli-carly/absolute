import BrandLogo from '@/components/BrandLogo'
import type { Company } from '@/lib/types'
import './letterhead.css'

// The top of anything that leaves the building. On screen it is a quiet header;
// printed, it is the letterhead. app/print.css also prints a condensed copy of
// the company name and document title in the running head of every page after
// the first, so page 4 of a schedule still says whose accounts it is.
export default function Letterhead({ company, title, subtitle, reference }: {
  company: Company
  title: string
  subtitle?: string
  /** An invoice or statement number, shown opposite the title. */
  reference?: string
}) {
  return (
    <header className="ph">
      <div className="ph-brand">
        <BrandLogo height={34} />
        <div className="ph-contact">
          {company.tagline && <span>{company.tagline}</span>}
          <span>{[company.location, company.phone, company.email].filter(Boolean).join(' · ')}</span>
        </div>
      </div>
      <div className="ph-doc">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
        {reference && <p className="ph-ref">{reference}</p>}
      </div>
    </header>
  )
}
