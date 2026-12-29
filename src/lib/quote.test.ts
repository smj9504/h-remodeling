import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QuoteSchema, quoteEmail } from './quote.ts'

const ok = { name: 'Dana Lee', phone: '703 555 0134', email: '', zip: '22101', message: 'Hello' }
test('accepts a phone or an email, and asks when both are missing', () => {
  assert.ok(QuoteSchema.safeParse(ok).success); assert.ok(QuoteSchema.safeParse({ ...ok, phone: '', email: 'dana@example.com' }).success)
  for (const bad of [{ phone: '' }, { phone: '555' }, { email: 'nope' }, { zip: '2210' }, { name: ' ' }, { message: 'x'.repeat(5000) }]) assert.equal(QuoteSchema.safeParse({ ...ok, ...bad }).success, false, JSON.stringify(bad).slice(0, 40))
})
test('a line break in the name cannot add mail headers', () => {
  const m = quoteEmail(QuoteSchema.parse({ ...ok, name: 'Dana\r\nBcc: other@example.com' })); assert.ok(!/[\r\n]/.test(m.subject))
})
test('the mail starts with the address to answer', () => {
  assert.match(quoteEmail(QuoteSchema.parse({ ...ok, email: 'dana@example.com' })).text, /^To answer, write to dana@example\.com\n/); assert.match(quoteEmail(QuoteSchema.parse(ok)).text, /^Name: /)
})
test('the price range is worked out again on the server, not taken from the browser', () => {
  const m = quoteEmail(QuoteSchema.parse({ ...ok, selection: { service: 'epoxy', tier: 'better', size: 450, low: 1, extras: { __proto__: 5, metallic: 1 } } }))
  assert.match(m.text, /Range shown: \$5,250 - \$8,600/); assert.match(m.text, /Metallic/)
  assert.doesNotMatch(quoteEmail(QuoteSchema.parse({ ...ok, selection: { service: 'constructor' } })).text, /price tool/)
})
