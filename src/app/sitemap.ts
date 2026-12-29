import type { MetadataRoute } from 'next'
import { BUSINESS, CHAPTERS } from '@/content/site'
export default function sitemap(): MetadataRoute.Sitemap { return [{ url: BUSINESS.url, priority: 1 }, ...CHAPTERS.map((c) => ({ url: `${BUSINESS.url}/${c.id}`, priority: 0.8 }))] }
