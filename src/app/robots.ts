import type { MetadataRoute } from 'next'
import { BUSINESS } from '@/content/site'
export default function robots(): MetadataRoute.Robots { return { rules: { userAgent: '*', allow: '/', disallow: '/api/' }, sitemap: `${BUSINESS.url}/sitemap.xml` } }
