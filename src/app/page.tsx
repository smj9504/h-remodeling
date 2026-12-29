import { AddOns, EstimateSection, QuoteSection } from '@/components/Sections'
import { Tour } from '@/components/tour/Tour'
import { CHAPTERS } from '@/content/site'

export default function Home() {
  return (
    <>
      <Tour house chapters={CHAPTERS.map((c) => c.id)} opening={<><h1>Walk through your remodel before it starts</h1><p>H Remodeling finishes basements, remodels kitchens and bathrooms, and builds decks across Virginia and Maryland. Scroll to go inside.</p><p className="acts"><a className="btn" href="#estimate">See a price range</a><a className="btn ghost" href="#quote">Ask for a quote</a></p><p className="also"><a href="#services">Also floor sanding, power washing and garage epoxy</a></p></>} />
      <EstimateSection /><AddOns /><QuoteSection />
    </>
  )
}
