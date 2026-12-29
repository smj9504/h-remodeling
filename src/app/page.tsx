import { AddOns, EstimateSection, QuoteSection } from '@/components/Sections'
import { Tour } from '@/components/tour/Tour'
import { CHAPTERS } from '@/content/site'

export default function Home() {
  return (
    <>
      <Tour house chapters={CHAPTERS.map((c) => c.id)} opening={<><h1>Walk through your remodel before it starts</h1><p>H Remodeling finishes basements and remodels kitchens, bathrooms and decks across Virginia and Maryland. Scroll to go inside.</p><p className="acts"><a className="btn" href="#estimate">See a price range</a><a className="btn ghost" href="#quote">Ask for a quote</a></p></>} />
      <EstimateSection /><AddOns /><QuoteSection />
    </>
  )
}
