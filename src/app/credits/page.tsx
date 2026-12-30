import type { Metadata } from 'next'
import models from '@/content/models.json'

export const metadata: Metadata = { title: 'Picture credits', description: 'Makers of the 3D models used in the pictures on this site.', alternates: { canonical: '/credits' }, robots: { index: false } }

/** The license asks for title, maker, source, license and whether something was changed */
export default function Credits() {
  const list = models.filter((m, i) => m.licence !== 'CC0' && models.findIndex((q) => q.url === m.url) === i)
  return (
    <section className="credits">
      <h1>Picture credits</h1>
      <p>Some of the older things in our basement pictures are 3D models made by these people. We simplified them, changed some colors and labels, and added dust for our renderings. They are used under the <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener license">Creative Commons Attribution 4.0</a> license.</p>
      <ul>{list.map((m) => <li key={m.name}><a href={m.url} rel="noopener">{m.title}</a> by {m.by}</li>)}</ul>
      <p>Other models and surface scans come from <a href="https://polyhaven.com" rel="noopener">Poly Haven</a> and <a href="https://ambientcg.com" rel="noopener">ambientCG</a> and are free of any conditions (CC0).</p>
    </section>
  )
}
