// The project ID and dataset are public identifiers (they ship in the Studio
// bundle), so the production values double as defaults. Never put a token here.
export const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || 'q4uhy5zv';
export const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET || 'production';
export const apiVersion = '2024-01-01';
