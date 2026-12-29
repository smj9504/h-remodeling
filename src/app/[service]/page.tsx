import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { EstimateSection, QuoteSection } from '@/components/Sections'
import { Tour } from '@/components/tour/Tour'
import { image } from '@/content/renders'
import { BUSINESS, chapter, CHAPTERS } from '@/content/site'

type Props = { params: Promise<{ service: string }> }
export const dynamicParams = false
export const generateStaticParams = () => CHAPTERS.map((c) => ({ service: c.id }))
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = chapter((await params).service); if (!c) return {}
  const im = image(`${c.id}-${c.styles[0].id}`)
  return { title: `${c.name} in Virginia and Maryland`, description: c.metaDescription, openGraph: { title: `${c.name} | ${BUSINESS.name}`, description: c.metaDescription, ...(im ? { images: [im.src] } : {}) } }
}

export default async function ServicePage({ params }: Props) {
  const c = chapter((await params).service); if (!c) notFound()
  return (
    <>
      <Tour chapters={[c.id]} />
      <section className="about"><div><h2>What we do</h2><p>{c.lead}</p></div><ul>{c.scope.map((s) => <li key={s}>{s}</li>)}</ul></section>
      <section className="looks"><h2>Looks to start from</h2><div className="looks-row">{c.styles.map((s) => { const im = image(`${c.id}-${s.id}`); return <figure key={s.id}>{im && <Image src={im.src} width={im.width} height={im.height} alt={`${s.name} (3D visualization)`} sizes="(min-width: 900px) 45vw, 100vw" placeholder="blur" blurDataURL={im.blurDataURL} />}<figcaption><strong>{s.name}</strong> {s.about}</figcaption></figure> })}</div></section>
      <EstimateSection only={c.id} /><QuoteSection />
      <nav className="next" aria-label="Other rooms">{CHAPTERS.filter((q) => q.id !== c.id).map((q) => <Link key={q.id} href={`/${q.id}`}>{q.name}</Link>)}</nav>
    </>
  )
}
