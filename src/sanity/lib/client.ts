import { createClient } from '@sanity/client';
import { createImageUrlBuilder, type SanityImageSource } from '@sanity/image-url';
import { apiVersion, dataset, projectId } from '../env';

export const client = createClient({
  projectId,
  dataset,
  apiVersion,
  useCdn: process.env.NODE_ENV === 'production',
  perspective: 'published',
});

const builder = createImageUrlBuilder({ projectId, dataset });

// Applies the Studio crop. WebP is requested explicitly because the Next.js
// optimizer can't decode some originals (e.g. HEIC photos from iPhones).
export function getImageUrl(source: SanityImageSource): string {
  return builder.image(source).width(2048).fit('max').format('webp').quality(90).url();
}

export interface LocalizedText {
  en?: string;
  ko?: string;
  zh?: string;
}

export interface SanityProject {
  _id: string;
  title?: LocalizedText;
  slug: string;
  description?: LocalizedText;
  category: 'kitchen' | 'bathroom' | 'flooring' | 'decking';
  location?: string;
  year?: string;
  duration?: LocalizedText;
  mainImage: SanityImageSource;
  gallery?: Array<{ image: SanityImageSource; alt?: LocalizedText }> | null;
  seo?: {
    metaTitle?: LocalizedText;
    metaDescription?: LocalizedText;
  };
}
