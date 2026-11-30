import { cache } from 'react';
import { MIGRATION_MARKER_ID } from '../migration';
import { client, type LocalizedText, type SanityProject } from './client';
import { portfolioQuery } from './queries';

interface PortfolioResult {
  migrated: boolean;
  projects: SanityProject[];
}

// Errors are deliberately not caught. When a revalidation throws, Next.js keeps
// serving the last good page; returning [] would publish an empty portfolio.
export const fetchPortfolio = cache(
  (): Promise<PortfolioResult> =>
    client.fetch<PortfolioResult>(
      portfolioQuery,
      { markerId: MIGRATION_MARKER_ID },
      { next: { revalidate: 60 } }
    )
);

export function getLocalizedText(
  field: LocalizedText | null | undefined,
  locale: string,
  fallback = ''
): string {
  return field?.[locale as keyof LocalizedText] || field?.en || fallback;
}
