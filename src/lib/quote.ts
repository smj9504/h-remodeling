import { z } from 'zod'
import { describe, normalize, isService } from './estimate.ts'
import { cleanPicks, describePicks, ROOMS } from './finishes.ts'

const line = (max: number) => z.string().trim().max(max).transform((v) => v.replace(/[\r\n]+/g, ' '))
export const QuoteSchema = z.object({
  name: line(100).pipe(z.string().min(2, 'Please tell us your name.')),
  phone: line(40).refine((v) => v === '' || v.replace(/\D/g, '').length >= 10, 'Please enter a phone number with area code.'),
  email: line(200).refine((v) => v === '' || z.email().safeParse(v).success, 'Please check the email address.'),
  zip: line(10).refine((v) => v === '' || /^\d{5}$/.test(v), 'A ZIP code has five digits.'),
  message: z.string().trim().max(4000),
  selection: z.unknown().optional(),
  /** Materials picked for rooms the selection is not about, by room */
  finishes: z.unknown().optional(),
  /** Hidden field. People leave it empty. */
  hr_check: z.string().optional(),
}).refine((v) => v.phone || v.email, { path: ['phone'], message: 'Please leave a phone number or an email address.' })
export type Quote = z.infer<typeof QuoteSchema>

export function quoteEmail(q: Quote): { subject: string; text: string } {
  const raw = q.selection as { service?: unknown } | null | undefined, s = raw && typeof raw === 'object' && isService(raw.service) ? normalize(raw as { service: 'basement' }) : null
  const picked = ROOMS.flatMap((r) => { const v = r !== s?.service && q.finishes && typeof q.finishes === 'object' && Object.hasOwn(q.finishes, r) ? cleanPicks(r, (q.finishes as Record<string, unknown>)[r]) : undefined; return v ? [{ room: r, lines: describePicks(r, v) }] : [] })
  // Gmail ignores Reply-To on mail an account sends to itself, so the address to answer comes first
  const text = [...(q.email ? [`To answer, write to ${q.email}`, ''] : []), `Name: ${q.name}`, `Phone: ${q.phone || '-'}`, `Email: ${q.email || '-'}`, `ZIP: ${q.zip || '-'}`, '', q.message || '(no message)', ...(s ? ['', `--- From the price tool: ${s.service} ---`, ...describe(s)] : []), ...picked.flatMap((p) => ['', `--- Finishes picked: ${p.room} ---`, ...p.lines])].join('\n'), about = s?.service ?? picked.map((p) => p.room).join(', ')
  return { subject: `Quote request${about ? ` (${about})` : ''} from ${q.name}`, text }
}
