// The blankets one by one, in the order in which they come down: size, where every point starts, what already lies there. x runs across the blanket, y up its length; the vinyl faces x cross y.
export default ({ noise, WALL_X }) => {
  const lerp = (a, b, t) => a + (b - a) * t, sm = (t) => t * t * (3 - 2 * t)
  /** A length that follows `left` at x = 0 and `right` at x = w: outlines as [out from the wall, up] by arc length, set down at `at`, turned by `yaw` (0: against the west wall, x to the north) */
  const lay = ({ w, l, at, yaw = 0, left, right = left, skew = 0, rough = 0.02, seed }) => {
    const f = noise(seed), g = noise(seed + 50), run = (p) => { const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return (y) => { const q = (y / l) * s[s.length - 1]; let i = 1; while (i < p.length - 1 && s[i] < q) i++; const t = (q - s[i - 1]) / (s[i] - s[i - 1] || 1); return [lerp(p[i - 1][0], p[i][0], t), lerp(p[i - 1][1], p[i][1], t)] } }, L = run(left), R = run(right), c = Math.cos(yaw), d = Math.sin(yaw)
    return (x, y) => { const t = sm(x / w), a = L(y), b = R(y), out = lerp(a[0], b[0], t) + rough * f(x * 2.2, y * 2.2), up = 0.02 + lerp(a[1], b[1], t) + rough * 0.7 * (1 + g(x * 2.2, y * 2.2)), q = -(x - w / 2) - skew * (y - l / 2); return [at[0] + out * c + q * d, up, at[1] + q * c - out * d] }
  }
  /** Rolled up loosely, the vinyl outside, x along the axis */
  const roll = ({ w, l, at, yaw, r0 = 0.045, gap = 0.05, h = 0, seed, tele = 0.05 }) => { const f = noise(seed), g = noise(seed + 9), c = Math.cos(yaw), d = Math.sin(yaw), k = gap / 6.283, th = (s) => (-r0 + Math.sqrt(r0 * r0 + 2 * k * s)) / k, R = r0 + k * th(l); return (x, y) => { const a = th(y), r = r0 + k * a + 0.006 * f(x * 2, a * 0.6), b = a - th(l) - 2.2, q = x - w / 2 - tele * g(a * 0.5, 1) - 0.05 * (1 - y / l); return [at[0] + r * Math.sin(b) * c + q * d, h + R + 0.01 + r * Math.cos(b), at[1] + q * c - r * Math.sin(b) * d] } }
  const X = WALL_X + 0.05, P = (o) => ({ bend: 5, floor: 0.8, wall: 0.7, steps: 160, rough: 0.05, ...o, start: lay({ rough: 0.05, ...o }) }), O = (o) => ({ bend: 1.7, floor: 0.6, steps: 130, t: 0.044, ...o, start: roll(o) })
  /** Points that stay caught where they are: [x, y, radius] each */
  const caught = (...l) => [[0, 1e9, (x, y) => l.some(([a, b, r]) => Math.hypot(x - a, y - b) < r), () => [0, 0, 0]]]
  return {
    // 40: the first one off the wall slid to its foot; its lower half lies out on the floor, the torn end has flopped over
    a: P({ w: 1.22, l: 1.24, seed: 1, at: [X, -2.95], left: [[0.62, 0], [0.42, 0.03], [0.34, 0.14], [0.22, 0.12], [0.06, 0.05], [0, 0.2], [0.05, 0.26], [0.16, 0.2]], right: [[0.5, 0], [0.32, 0.03], [0.05, 0.03], [0.0, 0.2], [0, 0.4], [0.04, 0.48], [0.16, 0.42]], hold: caught([0.42, 1.0, 0.05], [1.05, 0.98, 0.05]), floor: 0.5, steps: 180 }),
    b: P({ w: 1.1, l: 0.95, seed: 2, at: [-3.3, -2.16], yaw: -0.45, left: [[-0.45, 0], [0.1, 0.02], [0.32, 0.02], [0.36, 0.09], [0.28, 0.14], [0.2, 0.1]], right: [[-0.3, 0.02], [-0.05, 0.04], [0.12, 0.03], [0.18, 0.12], [0.1, 0.2], [-0.12, 0.17], [-0.32, 0.06]], rough: 0.05, floor: 0.9 }),
    // 41: folded in half by its own fall; the second one from the wall beside the door
    c: P({ w: 1.22, l: 1.24, seed: 3, at: [X, -1.5], skew: 0.12, left: [[0.05, 0], [0.4, 0], [0.58, 0.02], [0.62, 0.1], [0.5, 0.2], [0.3, 0.15], [0.12, 0.1], [0.0, 0.2]], right: [[0.12, 0], [0.4, 0], [0.5, 0.02], [0.54, 0.09], [0.42, 0.16], [0.26, 0.12], [0.04, 0.16], [0, 0.26]], hold: caught([0.35, 1.2, 0.04], [0.8, 1.21, 0.04]) }),
    d: P({ w: 1.22, l: 1.24, seed: 4, at: [-2.75, -3.0], yaw: -0.5, left: [[-0.2, 0], [0.2, 0.0], [0.42, 0.02], [0.46, 0.08], [0.4, 0.12], [0.05, 0.13], [-0.1, 0.05], [-0.3, 0]], right: [[-0.45, 0], [-0.1, 0.02], [0.05, 0.16], [0.14, 0.16], [0.24, 0.02], [0.45, 0]], on: ['a', 'b'] }),
    // 42: two lengths rolled up together, one folded in three, one slumped
    e: O({ w: 1.22, l: 2.0, seed: 5, at: [-3.3, -1.38], yaw: -0.16, on: ['b', 'c'] }),
    f: P({ w: 1.22, l: 1.24, seed: 6, at: [-3.55, -0.3], yaw: -0.25, skew: 0.15, left: [[-0.42, 0], [0.0, 0], [0.26, 0.02], [0.3, 0.09], [0.2, 0.17], [0.0, 0.1], [-0.12, 0.22], [-0.25, 0.1]], right: [[-0.36, 0], [-0.2, 0.1], [0.0, 0.12], [0.18, 0.03], [0.3, 0.1], [0.16, 0.2], [-0.04, 0.22], [-0.26, 0.12]], rough: 0.09, on: ['c'] }),
    g: P({ w: 1.22, l: 1.24, seed: 7, at: [X, 0.78], left: [[0.5, 0], [0.34, 0.03], [0.2, 0.14], [0.08, 0.05], [0.0, 0.2], [0, 0.4], [0.08, 0.42]], right: [[0.66, 0], [0.45, 0.1], [0.3, 0.16], [0.16, 0.03], [0.02, 0.06], [0, 0.24], [0.08, 0.3], [0.18, 0.24]], hold: caught([0.15, 1.0, 0.05], [0.75, 1.0, 0.05]), on: ['f'] }),
    // 43: two more rolls, one thrown on the others
    h: O({ w: 1.2, l: 2.1, seed: 8, at: [-2.72, -1.5], yaw: -0.72, on: ['b', 'd', 'e'] }),
    i: O({ w: 1.2, l: 1.7, seed: 9, at: [-3.14, -1.52], yaw: -0.42, h: 0.24, steps: 220, on: ['b', 'c', 'e', 'h'] }),
    j: P({ w: 1.22, l: 1.24, seed: 10, at: [X, -2.95], left: [[0.1, 0], [0.4, 0], [0.56, 0.02], [0.6, 0.1], [0.5, 0.18], [0.3, 0.13], [0.1, 0.15], [0.0, 0.3]], right: [[0.7, 0], [0.5, 0.05], [0.3, 0.16], [0.16, 0.1], [0.03, 0.12], [0, 0.3], [0.05, 0.34], [0.12, 0.28]], hold: caught([0.3, 1.2, 0.05], [0.75, 1.05, 0.05]), on: ['b', 'd'] }),
    k: P({ w: 1.2, l: 1.24, seed: 11, at: [-1.2, -3.25], yaw: 0.2, left: [[-0.2, 0], [0.2, 0.0], [0.4, 0.02], [0.44, 0.08], [0.36, 0.13], [0.05, 0.13], [-0.25, 0.08]], right: [[-0.3, 0], [0.1, 0], [0.3, 0.02], [0.35, 0.08], [0.28, 0.14], [0, 0.16], [-0.3, 0.05]] }),
    l: P({ w: 1.1, l: 1.24, seed: 12, at: [-3.25, 0.85], yaw: 0.5, left: [[-0.45, 0], [-0.2, 0.02], [-0.04, 0.17], [0.06, 0.17], [0.2, 0.02], [0.45, 0]], right: [[-0.35, 0], [0.0, 0.0], [0.26, 0.03], [0.3, 0.1], [0.22, 0.15], [0.0, 0.12], [-0.14, 0.05]], on: ['f', 'g'] }),
  }
}
