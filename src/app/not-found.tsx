import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Page not found', alternates: { canonical: null } }
export default function NotFound() { return <section className="lost"><h1>This page is not here anymore</h1><p>The site was rebuilt and some addresses changed.</p><p><Link className="btn" href="/">Go to the home page</Link></p></section> }
