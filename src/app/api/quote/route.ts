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

export async function POST(req: Request) {
  if (Number(req.headers.get('content-length') ?? 0) > 20_000) return reply(413, { error: 'That message is too long.' })
  let body: unknown; try { body = await req.json() } catch { return reply(400, { error: 'The form did not arrive in one piece. Please try again.' }) }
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
