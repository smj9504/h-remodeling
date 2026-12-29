import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildTimeline, momentAt, offsetOf } from './timeline.ts'

test('story progress is continuous and always moves forward', () => {
  const { segments, length } = buildTimeline(['basement', 'kitchen'], true)
  assert.deepEqual(segments.map((s) => s.kind).filter((k, i, a) => k !== a[i - 1]), ['opening', 'link', 'phase', 'link', 'phase'])
  let last = { strip: '', p: 0 }
  for (let y = 0; y <= length; y += 0.01) {
    const m = momentAt(segments, y)
    assert.ok(m.p >= 0 && m.p <= 1)
    if (m.strip === last.strip) assert.ok(m.p >= last.p && m.p - last.p < 0.02, `${m.strip} jumps at ${y}`); else { assert.ok(last.strip === '' || last.p > 0.98); assert.ok(m.p < 0.02) }
    last = m
  }
  assert.equal(last.strip, 'kitchen')
})
test('jumping to a phase lands inside it, and the ends are safe', () => {
  const { segments, length } = buildTimeline(['decking'], false)
  for (const s of segments) assert.equal(momentAt(segments, offsetOf(segments, s.key)).seg.key, s.key)
  assert.equal(momentAt(segments, -5).p, 0); assert.equal(momentAt(segments, length + 5).p, 1)
})
