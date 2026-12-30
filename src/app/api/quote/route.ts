import nodemailer from 'nodemailer'
import { BUSINESS } from '@/content/site'
import { QuoteSchema, quoteEmail } from '@/lib/quote'

export const runtime = 'nodejs'
const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const CALL = `Please call us at ${BUSINESS.phone} or write to ${BUSINESS.email}.`

/** Simple brake on repeated posts. It is per server instance, so it slows bots down rather than stopping them. */
const recent = new Map<string, number[]>()
function tooMany(ip: string) {
  const now = Date.now(), list = (recent.get(ip) ?? []).filter((t) => now - t < 600_000); list.push(now); recent.set(ip, list)
  if (recent.size > 2000) recent.clear()
  return list.length > 5
}

/** Without scripts the browser posts the plain form and shows the answer as a page, so that answer is a small page. It holds only our own words, nothing the visitor typed. */
export async function POST(req: Request) {
  if (/json/.test(req.headers.get('content-type') ?? '')) return handle(req, () => req.json())
  const r = await handle(req, async () => ({ name: '', phone: '', email: '', zip: '', message: '', ...Object.fromEntries(await req.formData()) })), j = (await r.json()) as { error?: string; fields?: Record<string, string> }
  const say = r.ok ? ['Thank you. Your request is on its way, and we will get back to you.'] : [...(j.fields ? Object.values(j.fields) : [j.error ?? CALL]), 'Use the back button to return to the form.']
  const html = say.map((t) => `<p>${t}</p>`).join('').replaceAll(BUSINESS.phone, `<a href="${BUSINESS.phoneHref}">${BUSINESS.phone}</a>`).replaceAll(BUSINESS.email, `<a href="mailto:${BUSINESS.email}">${BUSINESS.email}</a>`)
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${BUSINESS.name}</title><body style="font:1.15rem/1.5 system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1.2rem;color:#16211d;background:#eff1ed">${html}</body></html>`, { status: r.status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
}

async function handle(req: Request, read: () => Promise<unknown>) {
  if (Number(req.headers.get('content-length') ?? 0) > 20_000) return reply(413, { error: 'That message is too long.' })
  let body: unknown; try { body = await read() } catch { return reply(400, { error: 'The form did not arrive in one piece. Please try again.' }) }
  const parsed = QuoteSchema.safeParse(body)
  if (!parsed.success) return reply(422, { error: 'Please check the marked fields.', fields: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) })
  if (parsed.data.hr_check) return reply(400, { error: `Your request was not sent. ${CALL}` })
  if (tooMany(req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local')) return reply(429, { error: `That is a lot of requests at once. ${CALL}` })
  const user = process.env.GMAIL_USER || BUSINESS.email, pass = process.env.GMAIL_APP_PASSWORD
  if (!pass) { console.error('Quote form: GMAIL_APP_PASSWORD is not set'); return reply(503, { error: `Your request was not sent, because our mail is not working. ${CALL}` }) }
  try {
    const { subject, text } = quoteEmail(parsed.data)
    await nodemailer.createTransport({ service: 'gmail', auth: { user, pass } }).sendMail({ from: { name: BUSINESS.name, address: user }, to: BUSINESS.email, ...(parsed.data.email ? { replyTo: { name: parsed.data.name, address: parsed.data.email } } : {}), subject, text })
    return reply(200, { ok: true })
  } catch (e) { console.error('Quote form: sending failed', e instanceof Error ? e.message : e); return reply(502, { error: `Your request was not sent. ${CALL}` }) }
}
