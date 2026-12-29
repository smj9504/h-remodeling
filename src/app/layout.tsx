import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import type { ReactNode } from 'react'
import { Footer, Header } from '@/components/Chrome'
import { AREAS, BUSINESS } from '@/content/site'
import './globals.css'

const archivo = localFont({ src: '../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2', weight: '100 900', variable: '--font', display: 'swap', declarations: [{ prop: 'font-stretch', value: '62% 125%' }] })
const description = 'H Remodeling finishes basements and remodels bathrooms, kitchens and decks in Virginia and Maryland. Walk through a whole project, then see a price range for yours.'

export const metadata: Metadata = {
  metadataBase: new URL(BUSINESS.url),
  title: { default: 'H Remodeling | Basements, bathrooms, kitchens and decks in VA and MD', template: '%s | H Remodeling' },
  description, alternates: { canonical: './' },
  openGraph: { type: 'website', siteName: BUSINESS.name, locale: 'en_US', description, images: [{ url: '/og.jpg', width: 1200, height: 630, alt: 'A brick colonial house (computer visualization)' }] },
  formatDetection: { telephone: false },
}
export const viewport: Viewport = { themeColor: '#16211d', width: 'device-width', initialScale: 1 }

const jsonLd = {
  '@context': 'https://schema.org', '@type': 'HomeAndConstructionBusiness', name: BUSINESS.name, url: BUSINESS.url, telephone: BUSINESS.phoneHref.slice(4), email: BUSINESS.email, sameAs: [BUSINESS.instagram],
  areaServed: AREAS.map((a) => ({ '@type': 'State', name: a.state })),
  openingHours: ['Mo-Fr 08:00-18:00', 'Sa 09:00-17:00'],
}
/** Decided before first paint so the page never jumps between the still and the moving version. */
const motion = `try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.dataset.motion='on'}catch(e){}`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: motion }} /></head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      </body>
    </html>
  )
}
