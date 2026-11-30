import { getTranslations } from 'next-intl/server';
import { PROJECTS, sortForDisplay, type ProjectCategory } from '@/data/projects';
import { getImageUrl, type SanityProject } from '@/sanity/lib/client';
import { fetchPortfolio, getLocalizedText } from '@/sanity/lib/fetch';

export interface PortfolioImage {
  src: string;
  alt?: string;
}

export interface PortfolioProject {
  id: string;
  slug: string;
  category: ProjectCategory;
  title: string;
  description: string;
  location: string;
  year: string;
  duration: string;
  /** The first image is the main image. */
  images: [PortfolioImage, ...PortfolioImage[]];
  metaTitle?: string;
  metaDescription?: string;
}

function titleFromSlug(slug: string): string {
  return slug
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function fromSanity(project: SanityProject, locale: string): PortfolioProject {
  const gallery = (project.gallery ?? []).map(({ image, alt }) => ({
    src: getImageUrl(image),
    alt: getLocalizedText(alt, locale) || undefined,
  }));

  return {
    id: project._id,
    slug: project.slug,
    category: project.category,
    title: getLocalizedText(project.title, locale, titleFromSlug(project.slug)),
    description: getLocalizedText(project.description, locale),
    location: project.location ?? '',
    year: project.year ?? '',
    duration: getLocalizedText(project.duration, locale),
    images: [{ src: getImageUrl(project.mainImage) }, ...gallery],
    metaTitle: getLocalizedText(project.seo?.metaTitle, locale) || undefined,
    metaDescription: getLocalizedText(project.seo?.metaDescription, locale) || undefined,
  };
}

async function getStaticProjects(locale: string): Promise<PortfolioProject[]> {
  const t = await getTranslations({ locale, namespace: 'projectDetails' });

  return sortForDisplay(PROJECTS).map((project) => {
    const [main, ...rest] = project.images;
    const titleKey = `${project.slug}.title`;
    const descriptionKey = `${project.slug}.description`;

    return {
      id: String(project.id),
      slug: project.slug,
      category: project.category,
      title: t.has(titleKey) ? t(titleKey) : titleFromSlug(project.slug),
      description: t.has(descriptionKey) ? t(descriptionKey) : '',
      location: project.location,
      year: project.year,
      duration: project.duration,
      images: [{ src: main }, ...rest.map((src) => ({ src }))],
    };
  });
}

export async function getPortfolioProjects(locale: string): Promise<PortfolioProject[]> {
  const { migrated, projects } = await fetchPortfolio();
  return migrated
    ? projects.map((project) => fromSanity(project, locale))
    : getStaticProjects(locale);
}

export async function getPortfolioProject(
  slug: string,
  locale: string
): Promise<PortfolioProject | undefined> {
  return (await getPortfolioProjects(locale)).find((project) => project.slug === slug);
}

export async function getPortfolioSlugs(): Promise<string[]> {
  const { migrated, projects } = await fetchPortfolio();
  return (migrated ? projects : PROJECTS).map((project) => project.slug);
}
