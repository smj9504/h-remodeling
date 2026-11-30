import { groq } from 'next-sanity';

// `migrated` and `projects` are read together so a page never mixes a stale
// migration flag with newer content.
export const portfolioQuery = groq`{
  "migrated": count(*[_id == $markerId]) > 0,
  "projects": *[
    _type == "project" &&
    isPublished == true &&
    defined(slug.current) &&
    defined(mainImage.asset) &&
    category in ["kitchen", "bathroom", "flooring", "decking"]
  ] | order(coalesce(order, 0) asc, _createdAt desc) {
    _id,
    title,
    "slug": slug.current,
    description,
    category,
    location,
    year,
    duration,
    "mainImage": mainImage { asset, crop, hotspot },
    "gallery": gallery[defined(asset)] {
      "image": { "asset": asset, "crop": crop, "hotspot": hotspot },
      alt
    },
    seo
  }
}`;
