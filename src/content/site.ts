import type { ServiceId, TierId } from '../lib/pricing.ts'

/** Business facts. Change them here and they change everywhere. */
export const BUSINESS = {
  name: 'H Remodeling',
  url: 'https://www.h-remodeling.com',
  phone: '(703) 585-9517',
  phoneHref: 'tel:+17035859517',
  email: 'hremodeling05@gmail.com',
  instagram: 'https://www.instagram.com/hremodeling05',
  facebook: 'https://www.facebook.com/profile.php?id=61584490866793',
  /** Day, hours as shown, hours as search engines read them */
  hours: [['Monday to Friday', '8 am to 6 pm', 'Mo-Fr 08:00-18:00'], ['Saturday', '9 am to 5 pm', 'Sa 09:00-17:00']] as const,
  /** Business address for search engines, same as on the Google Business Profile. Left out of the page until it is filled in. */
  address: null as { town: string; state: 'VA' | 'MD'; zip?: string } | null,
  /** License line shown in the footer. Maryland requires the MHIC number in advertising: fill these in before launch. */
  licenses: [] as { label: string; number: string }[],
}

export const AREAS = [
  { state: 'Virginia', places: ['Alexandria', 'Arlington', 'Fairfax', 'Falls Church', 'McLean', 'Tysons', 'Vienna'] },
  { state: 'Maryland', places: ['Bethesda', 'Potomac', 'Rockville', 'Silver Spring'] },
]

export type ChapterId = 'basement' | 'bathroom' | 'kitchen' | 'decking'
export type PhaseId = 'before' | 'design' | 'demolition' | 'construction' | 'finished'
export const PHASE_IDS: PhaseId[] = ['before', 'design', 'demolition', 'construction', 'finished']

export interface Style { id: string; name: string; about: string; /** Finish level and layout the picture shows */ tier: TierId; layout: string; extras?: Record<string, number>; /** What the picture shows but the price leaves out */ apart?: string }
export interface Chapter {
  id: ChapterId; name: string; title: string; lead: string; metaDescription: string
  phases: Record<PhaseId, { label: string; text: string; /** What the crew is doing, from which point of the story clock on (0..1, the same clock as the 3D scenes) */ steps?: [number, string][] }>
  styles: Style[]
  /** What the job covers, for the service page */
  scope: string[]
}

/** Order of the walk through the house. */
export const CHAPTERS: Chapter[] = [
  {
    id: 'basement', name: 'Basement finishing', title: 'From bare concrete to the best room in the house',
    lead: 'An unfinished basement already has the walls, the slab and the space. We add everything that makes it a place you use every day.',
    metaDescription: 'Basement finishing in Virginia and Maryland. Scroll through a 3D rendering, from bare slab to finished family room, and see a price range for your own.',
    phases: {
      before: { label: 'Unfinished', text: 'Bare slab, open joists, pipes and a few bulbs. Plenty of space that nobody uses.' },
      design: { label: 'Design', text: 'We lay the rooms out at full size on your floor, so you can walk the plan before anything is built.' },
      demolition: { label: 'Clear and prep', text: 'Storage and old insulation go out, and the block walls are scrubbed and sealed. Then the slab is cut open so the bar and floor drains can go in below it.', steps: [[0, 'Storage cleared out'], [0.3214, 'Old insulation down'], [0.3452, 'Walls scrubbed and sealed'], [0.369, 'Slab cut for the drains'], [0.4008, 'Trench dug, old main found'], [0.4087, 'New drain pipe laid'], [0.4246, 'Gravel, steel and concrete']] },
      construction: { label: 'Construction', text: 'Foam board and framing, then pipes and wiring while the walls are open. Then insulation, drywall and paint, floor, trim and built-ins.', steps: [[0, 'New concrete over the drains'], [0.4563, 'Foam board on the block'], [0.4802, 'Walls and ceiling framed'], [0.5198, 'Wiring and pipes'], [0.5595, 'Insulation'], [0.5754, 'Drywall'], [0.631, 'Joints taped and finished'], [0.6627, 'Slab cracks filled and checked'], [0.6786, 'Paint'], [0.7103, 'Underlayment and floor'], [0.7659, 'Trim'], [0.7897, 'Fireplace and cabinets']] },
      finished: { label: 'Finished', text: 'A media wall, a bar and room for everyone, on a floor you already owned.', steps: [[0, 'Bar tile, the last job'], [0.877, 'Lights on'], [0.9087, 'Ready to use']] },
    },
    styles: [
      { id: 'lounge', name: 'Family lounge', about: 'Media wall, wet bar, warm wood', tier: 'best', layout: 'open', extras: { bar: 1 } },
      { id: 'bar', name: 'Bar and games', about: 'Wet bar, darker walls, brass', tier: 'best', layout: 'suite' },
      { id: 'gym', name: 'Home gym', about: 'Mirror wall, rubber floor, wood accents', tier: 'better', layout: 'open', apart: 'Mirrors, rubber floor and sauna are priced separately.' },
    ],
    scope: ['Framing, insulation and drywall', 'Bathrooms, wet bars and bedrooms', 'Egress windows', 'Electrical, lighting and media walls', 'Plank, tile or carpet floors', 'Moisture checks and drainage'],
  },
  {
    id: 'kitchen', name: 'Kitchen remodeling', title: 'Take out one wall and the whole floor changes',
    lead: 'Most colonials close the kitchen off from the rooms people live in. Opening it up is often the biggest single change you can make to the house.',
    metaDescription: 'Kitchen remodeling in Virginia and Maryland. A 3D rendering shows a closed-off kitchen opening up, step by step. Get a price range for yours.',
    phases: {
      before: { label: 'Before', text: 'Orange oak, a low soffit, and a wall between the cook and everyone else.' },
      design: { label: 'Design', text: 'Cabinets, island and walkways drawn to size in your own kitchen.' },
      demolition: { label: 'Demolition', text: 'Cabinets and floor come out and the walls are opened, so old pipes and wiring can be seen and dealt with. The wall comes down once the ceiling is held up.', steps: [[0, 'Appliances and cabinets out'], [0.344, 'Soffit and walls opened'], [0.376, 'Drywall off the dividing wall'], [0.4085, 'Ceiling held up, studs cut out'], [0.431, 'Cleared to the studs']] },
      construction: { label: 'Construction', text: 'New drains, water lines and wiring go in first and are tested. A new beam takes over from the temporary wall. Then drywall, paint and floor, cabinets, stone and tile, and last the sink, doors and appliances.', steps: [[0, 'Floor opened for plumbing'], [0.4485, 'New drain under the floor'], [0.4645, 'Water, gas and wiring'], [0.4805, 'Pipes tested and inspected'], [0.4885, 'New subfloor over the pipes'], [0.504, 'New beam in, then insulation'], [0.527, 'Drywall'], [0.556, 'Joints taped and finished'], [0.579, 'Paint'], [0.6155, 'Floor scraped, felt rolled out'], [0.6315, 'Oak floor'], [0.675, 'Cabinet boxes, set level'], [0.7475, 'Counters measured and set'], [0.7755, 'Tile'], [0.7895, 'Sink connected, doors hung'], [0.8135, 'Faucet, appliances and lights']] },
      finished: { label: 'Finished', text: 'White shaker, warm wood, quartz and gold, with an island everyone ends up at.' },
    },
    styles: [
      { id: 'warm', name: 'White, wood and gold', about: 'Oak island, marble-look quartz', tier: 'best', layout: 'open' },
      { id: 'classic', name: 'Classic white', about: 'Shaker doors, white quartz, nickel', tier: 'better', layout: 'open' },
      { id: 'navy', name: 'Navy and white', about: 'Navy base cabinets, brass pulls', tier: 'better', layout: 'open' },
    ],
    scope: ['Cabinets and islands', 'Quartz, quartzite and granite counters', 'Tile and full-height backsplashes', 'Wall removal and beams', 'Plumbing, electrical and lighting', 'Floors and paint'],
  },
  {
    id: 'bathroom', name: 'Bathroom remodeling', title: 'Stone, wood, gold, and a tub that stands on its own',
    lead: 'A look many homeowners ask for: large marble-look tile, a glass shower with a lit niche, warm wood and brushed gold.',
    metaDescription: 'Bathroom remodeling in Virginia and Maryland. See a dated bathroom become a walk-in shower and freestanding tub in 3D, then get a price range.',
    phases: {
      before: { label: 'Before', text: 'A corner tub nobody fills and a tight shower stall.' },
      design: { label: 'Design', text: 'Shower, tub and vanity placed to the inch, with the drains in mind.' },
      demolition: { label: 'Demolition', text: 'Tile, tub and vanity come out, down to the studs, joists and old pipes. Water damage is easy to miss until the walls are open, so everything rotten goes too.', steps: [[0, 'Vanity, toilet and mirrors out'], [0.3373, 'Shower and tub tile off'], [0.3532, 'Old tub out, walls opened'], [0.3929, 'Rotten subfloor cut out'], [0.4087, 'Down to studs and joists']] },
      construction: { label: 'Construction', text: 'New drains and water lines, waterproofing on every wet wall, then large tile set and leveled one piece at a time.', steps: [[0, 'Old drains cut out'], [0.4563, 'Joists repaired, new drains'], [0.4643, 'Hot and cold water lines'], [0.4722, 'New subfloor over the pipes'], [0.4881, 'Shower, niche and bench framed'], [0.5119, 'Valves and wiring'], [0.5357, 'Insulation'], [0.5437, 'Cement board'], [0.5754, 'Sloped pan, then waterproofing'], [0.623, 'Large tile, set to a laser line'], [0.6944, 'Floor tile'], [0.75, 'Grout'], [0.7738, 'Tub and wood slats'], [0.8135, 'Gold fixtures and glass']] },
      finished: { label: 'Finished', text: 'A walk-in shower, a lit niche and a freestanding tub.' },
    },
    styles: [
      { id: 'woodland', name: 'Stone, wood and gold', about: 'Marble-look tile, oak vanity', tier: 'best', layout: 'primary' },
      { id: 'classic', name: 'Classic white', about: 'Subway tile, marble-look mosaic floor, nickel', tier: 'better', layout: 'primary', extras: { glass: 1 } },
      { id: 'dark', name: 'Dark and warm', about: 'Charcoal stone, walnut, black', tier: 'best', layout: 'primary' },
    ],
    scope: ['Walk-in showers and glass', 'Freestanding tubs', 'Large-format tile and stone', 'Niches and layered lighting', 'Vanities and fixtures', 'Waterproofing and plumbing'],
  },
  {
    id: 'decking', name: 'Decks', title: 'One more room, and it has the best view',
    lead: 'A deck built on proper footings, with a solid frame, tight railings and stairs you trust.',
    metaDescription: 'Deck building in Virginia and Maryland. Follow a deck in 3D from footings to furniture, compare wood, cedar and composite, and see a price range.',
    phases: {
      before: { label: 'Before', text: 'Gray, cupped boards, loose balusters, and posts that lean.' },
      design: { label: 'Design', text: 'Size, stairs and railing drawn in place, one story up, before we order a board.' },
      demolition: { label: 'Demolition', text: 'The old deck comes apart board by board and leaves the yard. Then we look at the wall it was fastened to, because that is where the rot hides.', steps: [[0, 'Railing and stairs off'], [0.3294, 'Old boards up'], [0.377, 'Joists and posts down'], [0.4087, 'Ledger off, rot behind it']] },
      construction: { label: 'Construction', text: 'The wall is repaired and flashed first. Then footings, posts, beam and joists, and after that the boards, stairs and railing.', steps: [[0, 'Rotten wall cut open'], [0.4563, 'Wall repaired and flashed, footings dug'], [0.4722, 'New ledger, concrete poured'], [0.504, 'Posts and beam'], [0.5278, 'Joists on hangers'], [0.623, 'Joists taped'], [0.631, 'Deck boards'], [0.7183, 'Stairs'], [0.7579, 'Patio underneath'], [0.7738, 'Railing'], [0.8294, 'Lights']] },
      finished: { label: 'Finished', text: 'Room to cook, eat and sit out until the lights come on.' },
    },
    styles: [
      { id: 'composite', name: 'Composite', about: 'Warm gray-brown boards, white railing', tier: 'better', layout: 'raised', extras: { lights: 1 }, apart: 'The patio underneath is priced separately.' },
      { id: 'cedar', name: 'Cedar', about: 'Real wood, black balusters', tier: 'good', layout: 'raised', extras: { cedar: 1, lights: 1 }, apart: 'The patio underneath is priced separately.' },
      { id: 'premium', name: 'Premium', about: 'Dark boards, pergola, fire pit', tier: 'best', layout: 'multi', extras: { lights: 1 }, apart: 'Pergola, fire pit and patio are priced separately.' },
      { id: 'classic', name: 'Pressure-treated', about: 'Stained wood, simple rail', tier: 'good', layout: 'raised' },
    ],
    scope: ['Composite, PVC, cedar and pressure-treated', 'Raised and multi-level decks', 'Stairs, railings and lighting', 'Pergolas and benches', 'Old deck removal', 'Footings and permits'],
  },
]
export const chapter = (id: string) => CHAPTERS.find((c) => c.id === id)

export interface AddOn { id: string; service: Extract<ServiceId, 'sanding' | 'powerwash' | 'epoxy'>; scene: 'hardwood' | 'powerwash' | 'garage'; name: string; title: string; text: string; before: string; after: string }
export const ADDONS: AddOn[] = [
  { id: 'floor-sanding', service: 'sanding', scene: 'hardwood', name: 'Hardwood floor sanding and refinishing', title: 'Sand it back to new', text: 'Scratches, gray traffic paths and old orange finish come off. The wood underneath is usually in good shape.', before: 'Worn oak floor with scratches and gray traffic paths', after: 'The same oak floor after sanding, with an even satin finish' },
  { id: 'power-washing', service: 'powerwash', scene: 'powerwash', name: 'Power washing', title: 'Wash years off the outside', text: 'Low pressure on siding, higher pressure on concrete. Most green algae and dirt come off in one visit. Old black stains can take more work.', before: 'Siding and concrete stained with algae and dirt', after: 'The same siding and concrete after washing' },
  { id: 'garage-epoxy', service: 'epoxy', scene: 'garage', name: 'Garage floor epoxy', title: 'Give the garage a real floor', text: 'We grind the slab, fill the cracks and lay a flake floor that wipes clean.', before: 'Bare garage slab with oil stains and cracks', after: 'The same garage with a gray flake epoxy floor' },
]
export const SERVICE_NAMES: Record<ServiceId, string> = { basement: 'Basement', bathroom: 'Bathroom', kitchen: 'Kitchen', decking: 'Deck', sanding: 'Floor sanding', powerwash: 'Power washing', epoxy: 'Garage epoxy' }
export const VISUAL_NOTE = 'Pictures on this site are 3D renderings. They show the kind of work we do. They are not photos of finished projects.'
/** Part of every page's preview card */
export const PREVIEW = { type: 'website', siteName: BUSINESS.name, locale: 'en_US' } as const
