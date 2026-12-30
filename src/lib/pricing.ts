/**
 * PRICE MODEL. This is the only file to edit when real job costs change.
 *
 * low  = (base low  + rate low  x size) x layout factor x condition factors + layout add low  + options low
 * high = the same with the high numbers
 *
 * The starting numbers come from published Northern Virginia / DC / Maryland price guides, not from H Remodeling's
 * own invoices. Check them against real jobs before relying on them. Results are always shown as a planning range.
 */
export type ServiceId = 'basement' | 'bathroom' | 'kitchen' | 'decking' | 'sanding' | 'powerwash' | 'epoxy'
export type TierId = 'recoat' | 'good' | 'better' | 'best'
export type Pair = readonly [low: number, high: number]

export interface Tier { id: TierId; name: string; includes: string; base: Pair; rate: Pair }
export interface Layout { id: string; name: string; about: string; factor?: number; add?: Partial<Record<TierId, Pair>>; /** Typical size, used when the visitor picks this layout */ typical?: number }
export interface Extra {
  id: string; name: string
  /** Price each; `per` says what it multiplies by. 'factor' multiplies the job itself. */
  price: Pair; per: 'each' | 'sqft' | 'count' | 'factor'
  /** Where a finish level has a price of its own */
  at?: Partial<Record<TierId, Pair>>
  count?: { unit: string; min: number; max: number; start: number; step?: number }
  /** Offered only with these tiers / not with these layouts */
  tiers?: TierId[]; notLayouts?: string[]; onlyLayouts?: string[]
  /** Part of these finish levels already: shown as included, without a price of its own */
  includedIn?: TierId[]
  /** Where it is included the visitor can still leave it out, which takes its price off */
  optional?: true
}
export interface SizeMark { size: number; label: string }
export interface ServicePricing {
  id: ServiceId
  size: { min: number; max: number; start: number; step: number; what: string; marks: SizeMark[] }
  /** Results are rounded to this many dollars */
  round: number
  tiers: Tier[]; layouts: Layout[]; extras: Extra[]
}

export const PRICING: Record<ServiceId, ServicePricing> = {
  basement: {
    id: 'basement', round: 1000,
    size: { min: 400, max: 2000, start: 1000, step: 50, what: 'Floor area to finish', marks: [{ size: 600, label: 'Townhouse' }, { size: 1000, label: 'Typical colonial' }, { size: 1500, label: 'Large single-family' }] },
    tiers: [
      { id: 'good', name: 'Essential', includes: 'Framing, insulation, drywall or painted open ceiling, basic recessed lights, heating and cooling extended, carpet or entry-level plank floor, permits.', base: [10000, 14000], rate: [40, 58] },
      { id: 'better', name: 'Mid-range', includes: 'Drywall ceiling, layered recessed lighting, quality plank floor over subfloor, one or two partitions, trim, heating and cooling extended, permits.', base: [14000, 20000], rate: [54, 76] },
      { id: 'best', name: 'High-end', includes: 'Everything in Mid-range, plus built-ins or a media wall, accent and cove lighting, premium flooring, upgraded trim and sound insulation.', base: [20000, 30000], rate: [76, 108] },
    ],
    layouts: [
      { id: 'open', name: 'One open room', about: 'Family room, gym or play space' },
      { id: 'bedroom', name: 'Family room + bedroom', about: 'Legal bedroom with egress window', add: { good: [9000, 15000], better: [10000, 18000], best: [13000, 24000] } },
      { id: 'suite', name: 'Bedroom, bath and bar', about: 'A full second living level', add: { good: [28000, 42000], better: [42000, 73000], best: [55000, 82000] } },
    ],
    extras: [
      { id: 'fullbath', name: 'Full bathroom', price: [18000, 30000], at: { good: [12000, 17000] }, per: 'each', notLayouts: ['suite'] },
      { id: 'halfbath', name: 'Half bathroom', price: [8000, 15000], per: 'each', notLayouts: ['suite'] },
      { id: 'bar', name: 'Wet bar or kitchenette', price: [12000, 25000], at: { good: [7000, 10000] }, per: 'each', notLayouts: ['suite'] },
      { id: 'theater', name: 'Home theater room', price: [25000, 50000], per: 'each' },
      { id: 'egress', name: 'Extra egress window', price: [4000, 8000], per: 'each' },
      { id: 'sump', name: 'Sump pump or interior drain', price: [2000, 8000], per: 'each' },
      { id: 'entrance', name: 'New outside entrance', price: [10000, 25000], per: 'each' },
    ],
  },
  bathroom: {
    id: 'bathroom', round: 1000,
    size: { min: 20, max: 180, start: 40, step: 5, what: 'Bathroom floor area', marks: [{ size: 25, label: 'Small, about 5 × 5 ft' }, { size: 40, label: '5 × 8 ft' }, { size: 100, label: 'Large, about 10 × 10 ft' }] },
    tiers: [
      { id: 'good', name: 'Essential', includes: 'New fixtures in the same places, basic ceramic or acrylic surround, stock vanity, new floor, fan, light and permit.', base: [13000, 19000], rate: [155, 215] },
      { id: 'better', name: 'Mid-range', includes: 'Down to the studs: porcelain tile floor and wet walls, full waterproofing, semi-custom vanity with quartz, recessed lighting, permit.', base: [17000, 25000], rate: [270, 410] },
      { id: 'best', name: 'High-end', includes: 'Large-format porcelain or stone, custom vanity, designer fixtures, heated floor, layered lighting, permit. Frameless glass and niches where there is a shower.', base: [30000, 44000], rate: [330, 480] },
    ],
    layouts: [
      { id: 'powder', name: 'Powder room', about: 'Toilet and sink only', factor: 0.7, typical: 25 },
      { id: 'hall', name: 'Tub and shower combo', about: 'The classic 5 × 8 hall bath', factor: 1, typical: 40 },
      { id: 'walkin', name: 'Walk-in shower', about: 'Tiled shower with glass', factor: 1.12, typical: 50 },
      { id: 'primary', name: 'Freestanding tub + shower room', about: 'Primary bath with double vanity', factor: 1.12, add: { good: [5000, 12000], better: [6000, 13000], best: [8000, 16000] }, typical: 100 },
    ],
    extras: [
      { id: 'heated', name: 'Heated floor', price: [2000, 4500], per: 'each', tiers: ['good', 'better'], includedIn: ['best'] },
      // PLACEHOLDER: the niche price is a guess, not a published or real one. Together with the glass and bench it adds up to the 4,000 to 8,000 of the published bundle.
      { id: 'niche', name: 'Shower niche', price: [800, 1500], per: 'each', tiers: ['good', 'better'], notLayouts: ['powder'], includedIn: ['best'], optional: true },
      { id: 'glass', name: 'Frameless glass and bench', price: [3200, 6500], per: 'each', tiers: ['good', 'better'], onlyLayouts: ['walkin', 'primary'], includedIn: ['best'] },
      { id: 'tub', name: 'Freestanding soaking tub', price: [3500, 11000], per: 'each', notLayouts: ['primary', 'powder'] },
      { id: 'plumbing', name: 'Move plumbing fixtures', price: [1500, 5000], per: 'count', count: { unit: 'fixtures', min: 1, max: 4, start: 1 } },
    ],
  },
  kitchen: {
    id: 'kitchen', round: 1000,
    size: { min: 60, max: 350, start: 150, step: 10, what: 'Kitchen floor area', marks: [{ size: 80, label: 'Condo or townhouse' }, { size: 150, label: 'Typical colonial' }, { size: 250, label: 'Large eat-in' }] },
    tiers: [
      { id: 'good', name: 'Essential', includes: 'Sink and stove stay where they are. Refaced or stock cabinets, entry-level quartz or laminate, simple backsplash, new sink and lighting, standard appliances, permit.', base: [17000, 26000], rate: [100, 150] },
      { id: 'better', name: 'Mid-range', includes: 'Full remodel. Semi-custom cabinets, quartz, tile backsplash, flooring, recessed and under-cabinet lighting, mid-range appliances, design and permit.', base: [30000, 45000], rate: [200, 290] },
      { id: 'best', name: 'High-end', includes: 'Custom cabinets to the ceiling, premium quartz or quartzite, full-height backsplash, premium appliances, layered lighting, design and permit.', base: [45000, 62000], rate: [360, 520] },
    ],
    layouts: [
      { id: 'onewall', name: 'One wall', about: 'Everything on a single run', factor: 0.9, typical: 90 },
      { id: 'l', name: 'L-shape', about: 'Two walls that meet in a corner', factor: 1, typical: 150 },
      { id: 'u', name: 'U-shape', about: 'Cabinets on three sides', factor: 1.08, typical: 150 },
      { id: 'open', name: 'Open with island', about: 'A wall comes down, an island goes in', add: { good: [18000, 30000], better: [22000, 38000], best: [32000, 55000] }, typical: 200 },
    ],
    extras: [
      { id: 'island', name: 'Island, no sink', price: [6000, 15000], per: 'each', notLayouts: ['open'] },
      { id: 'sinkisland', name: 'Island with sink and dishwasher', price: [18000, 32000], per: 'each', notLayouts: ['open'] },
      { id: 'wall', name: 'Remove a non-structural wall', price: [2500, 8000], per: 'each', notLayouts: ['open'] },
      { id: 'plumbing', name: 'Move the sink or plumbing', price: [3000, 8000], per: 'each' },
      { id: 'gas', name: 'Move a gas line', price: [1500, 4000], per: 'each' },
      { id: 'appliances', name: 'Premium appliances', price: [8000, 20000], per: 'each', tiers: ['good', 'better'] },
    ],
  },
  decking: {
    id: 'decking', round: 1000,
    size: { min: 100, max: 800, start: 320, step: 10, what: 'Deck area', marks: [{ size: 140, label: 'Table for four' }, { size: 320, label: '16 × 20 ft' }, { size: 500, label: 'Dining + lounge' }] },
    tiers: [
      { id: 'good', name: 'Wood', includes: 'Footings, frame, pressure-treated boards (cedar is an option below), wood railing, one stair, permit.', base: [2800, 4500], rate: [48, 70] },
      { id: 'better', name: 'Composite', includes: 'Pressure-treated frame, mid-range composite boards with hidden fasteners, composite or aluminum railing, one stair, permit.', base: [5000, 7000], rate: [64, 95] },
      { id: 'best', name: 'Premium composite or PVC', includes: 'Top-line boards and a border, hidden fasteners, aluminum or cable railing, one stair, permit.', base: [4500, 6800], rate: [98, 138] },
    ],
    layouts: [
      { id: 'ground', name: 'Near the ground', about: 'Up to about 4 ft high', factor: 1 },
      { id: 'raised', name: 'One story up', about: 'Over a walkout basement', factor: 1.28 },
      { id: 'multi', name: 'Two levels', about: 'Lounge on one, dining on the other', factor: 1.35, typical: 450 },
    ],
    extras: [
      { id: 'remove', name: 'Remove the old deck', price: [2000, 5000], per: 'each' },
      { id: 'cedar', name: 'Cedar instead of pressure-treated', price: [8, 15], per: 'sqft', tiers: ['good'] },
      { id: 'lights', name: 'Step and post lighting', price: [1500, 4000], per: 'each' },
      { id: 'bench', name: 'Built-in bench', price: [2000, 4500], per: 'each' },
      { id: 'stair', name: 'Extra full-height stairs', price: [4000, 7500], per: 'each' },
      { id: 'cable', name: 'Cable railing', price: [80, 120], per: 'count', count: { unit: 'ft of railing', min: 10, max: 120, start: 50, step: 5 }, tiers: ['better'] },
      { id: 'glass', name: 'Glass railing', price: [150, 220], per: 'count', count: { unit: 'ft of railing', min: 10, max: 120, start: 50, step: 5 }, tiers: ['better', 'best'] },
    ],
  },
  sanding: {
    id: 'sanding', round: 50,
    size: { min: 200, max: 2500, start: 800, step: 50, what: 'Wood floor area', marks: [{ size: 300, label: 'One large room' }, { size: 800, label: 'Main level' }, { size: 1600, label: 'Two levels' }] },
    tiers: [
      { id: 'recoat', name: 'Screen and recoat', includes: 'Light buff and a fresh top coat for floors that are dull but not worn through.', base: [0, 0], rate: [1.5, 2.75] },
      { id: 'good', name: 'Sand, natural finish', includes: 'Full sand to bare wood, two or three clear coats.', base: [350, 450], rate: [2.75, 4.1] },
      { id: 'better', name: 'Sand and stain', includes: 'Full sand, new stain color with samples on your floor, sealer and finish coats.', base: [400, 600], rate: [3.7, 5.4] },
      { id: 'best', name: 'Low-dust, premium finish', includes: 'Dust-contained sanding, custom stain blend, premium low-odor finish with extra coats.', base: [600, 700], rate: [5, 7.2] },
    ],
    layouts: [],
    extras: [
      { id: 'stairs', name: 'Stairs', price: [60, 110], per: 'count', count: { unit: 'steps', min: 1, max: 40, start: 13 }, tiers: ['good', 'better', 'best'] },
      { id: 'dust', name: 'Dust containment', price: [0.5, 1], per: 'sqft', tiers: ['good', 'better'] },
      { id: 'maple', name: 'Maple floor', price: [0.5, 0.75], per: 'sqft', tiers: ['good', 'better', 'best'] },
    ],
  },
  powerwash: {
    id: 'powerwash', round: 25,
    size: { min: 1000, max: 5000, start: 2250, step: 50, what: 'Home size', marks: [{ size: 1500, label: 'Townhouse' }, { size: 2250, label: 'Typical colonial' }, { size: 3800, label: 'Large single-family' }] },
    tiers: [
      { id: 'good', name: 'Siding', includes: 'Soft wash of the house siding.', base: [150, 220], rate: [0.11, 0.165] },
      { id: 'better', name: 'Siding, driveway and walk', includes: 'Siding plus a two-car driveway and the front walk.', base: [300, 460], rate: [0.125, 0.185] },
      { id: 'best', name: 'Whole exterior', includes: 'Siding, driveway, walks and one deck or patio. Costs less than adding the deck or patio on its own.', base: [385, 560], rate: [0.125, 0.195] },
    ],
    layouts: [
      { id: 'two', name: 'Two stories', about: 'Most colonials', factor: 1 },
      { id: 'one', name: 'One story', about: 'Rambler or cottage', factor: 0.8 },
      { id: 'three', name: 'Three stories', about: 'Including a walkout level', factor: 1.25 },
      { id: 'town', name: 'Townhouse', about: 'Front and back only', factor: 0.65, typical: 1500 },
    ],
    extras: [
      { id: 'heavy', name: 'Heavy green algae or black stains', price: [1.35, 1.35], per: 'factor' },
      { id: 'fence', name: 'Fence, up to 100 ft', price: [320, 465], per: 'each' },
      { id: 'patio', name: 'Patio', price: [150, 290], per: 'each', tiers: ['good', 'better'] },
      { id: 'deck', name: 'Deck', price: [175, 400], per: 'each', tiers: ['good', 'better'] },
      { id: 'second', name: 'A second deck or patio', price: [150, 400], per: 'each', tiers: ['best'] },
    ],
  },
  epoxy: {
    id: 'epoxy', round: 50,
    size: { min: 200, max: 1000, start: 450, step: 10, what: 'Garage floor area', marks: [{ size: 250, label: 'One car' }, { size: 450, label: 'Two cars' }, { size: 700, label: 'Three cars' }] },
    tiers: [
      { id: 'good', name: 'Solid color', includes: 'Diamond grinding, minor crack fill, solid-color epoxy with light flakes and a clear coat.', base: [700, 950], rate: [4.2, 6.2] },
      { id: 'better', name: 'Full flake', includes: 'Diamond grinding, epoxy base, flakes over the whole floor, clear epoxy top coat.', base: [900, 1300], rate: [5.7, 8.2] },
      { id: 'best', name: 'Full flake, polyaspartic', includes: 'UV-stable top coat that resists hot tires. Back in use in about a day.', base: [1000, 1400], rate: [7.2, 10] },
    ],
    layouts: [],
    extras: [
      { id: 'metallic', name: 'Metallic finish instead of flakes', price: [4, 8], per: 'sqft', tiers: ['better', 'best'] },
      { id: 'strip', name: 'Remove an old coating', price: [2, 4], per: 'sqft' },
      { id: 'moisture', name: 'Moisture barrier primer', price: [1, 2], per: 'sqft' },
      { id: 'crack', name: 'Crack repair', price: [6, 18], per: 'count', count: { unit: 'ft of cracks', min: 5, max: 100, start: 15, step: 5 } },
    ],
  },
}
