import type { NextConfig } from 'next'

/** The previous site had /en, /ko and /zh versions of these pages. */
const OLD: [string, string][] = [
  ['projects/:slug(.*kitchen.*)', '/kitchen'], ['projects/:slug(.*bathroom.*)', '/bathroom'], ['projects/:slug(.*basement.*)', '/basement'], ['projects/:slug(.*deck.*)', '/decking'], ['projects/:slug(.*(?:epoxy|garage).*)', '/#garage-epoxy'],
  ['services', '/'], ['projects', '/'], ['projects/:slug*', '/'], ['about', '/'], ['contact', '/#quote'], ['', '/'],
]

const config: NextConfig = {
  poweredByHeader: false,
  images: { formats: ['image/avif', 'image/webp'], qualities: [75, 85] },
  async redirects() {
    return OLD.flatMap(([from, to]) => [{ source: `/:locale(en|ko|zh)${from ? '/' + from : ''}`, destination: to, permanent: true }, ...(from ? [{ source: '/' + from, destination: to, permanent: true }] : [])])
  },
  async headers() {
    return [
      { source: '/(frames|gi|renders/finishes)/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      { source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }, { key: 'X-Frame-Options', value: 'SAMEORIGIN' }, { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }] },
    ]
  },
}
export default config
