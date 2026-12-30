import Link from 'next/link'
import { AddOns, EstimateSection, FinishSection, QuoteSection } from '@/components/Sections'
import { Tour } from '@/components/tour/Tour'
import { CHAPTERS } from '@/content/site'

export default function Home() {
  return (
    <>
      <Tour house chapters={CHAPTERS.map((c) => c.id)} opening={<><h1>Walk through your remodel before it starts</h1><p>H Remodeling finishes basements, remodels kitchens and bathrooms, and builds decks across Virginia and Maryland. Scroll to go inside.</p><p className="acts"><Link className="btn" href="#estimate">See a price range</Link><Link className="btn ghost" href="#quote">Ask for a quote</Link></p><p className="also"><Link href="#services">Also floor sanding, power washing and garage epoxy</Link></p></>} />
      <FinishSection /><EstimateSection /><AddOns /><QuoteSection />
    </>
  )
}
