/**
 * Copies the projects in src/data/projects.ts (photos + en/ko/zh text) to Sanity.
 *
 *   npm run sanity:migrate:check   validate only, writes nothing
 *   npx sanity login               once, with an account that can edit the project
 *   npm run sanity:migrate         upload and switch the site over to Sanity
 *
 * Every document is created in one transaction together with the marker that
 * switches the site over, so a failed run never leaves the site half-migrated.
 * Re-running after a failure is safe: Sanity de-duplicates identical uploads.
 */
import { createReadStream, existsSync } from 'node:fs';
import path from 'node:path';
import { getCliClient } from 'sanity/cli';
import { PROJECTS, sortForDisplay, type Project } from '../src/data/projects';
import en from '../src/messages/en.json';
import ko from '../src/messages/ko.json';
import zh from '../src/messages/zh.json';
import { apiVersion } from '../src/sanity/env';
import { MIGRATION_MARKER_ID } from '../src/sanity/migration';

type Details = Record<string, { title: string; description: string } | undefined>;

const DETAILS: Record<'en' | 'ko' | 'zh', Details> = {
  en: en.projectDetails,
  ko: ko.projectDetails,
  zh: zh.projectDetails,
};
const CHECK_ONLY = process.argv.includes('--check');

const client = getCliClient({ apiVersion }).withConfig({
  useCdn: false,
  perspective: 'raw', // include drafts when looking for conflicts
});

const toFilePath = (src: string) => path.join(process.cwd(), 'public', src);

function localized(slug: string, field: 'title' | 'description') {
  return {
    en: DETAILS.en[slug]![field],
    ko: DETAILS.ko[slug]![field],
    zh: DETAILS.zh[slug]![field],
  };
}

function findProblems(projects: Project[]): string[] {
  const problems: string[] = [];
  const slugs = new Set<string>();

  for (const { slug, image, images } of projects) {
    if (slugs.has(slug)) problems.push(`${slug}: duplicate slug`);
    slugs.add(slug);

    if (image !== images[0]) problems.push(`${slug}: main image is not the first image`);
    for (const src of images) {
      if (!src || !existsSync(toFilePath(src))) problems.push(`${slug}: missing file ${src}`);
    }
    for (const [locale, details] of Object.entries(DETAILS)) {
      if (!details[slug]?.title || !details[slug]?.description) {
        problems.push(`${slug}: missing ${locale} title or description`);
      }
    }
  }
  return problems;
}

async function uploadImage(src: string) {
  const filePath = toFilePath(src);
  // "kitchen-4-1.webp" is easier to recognise in the Studio than "4-1.webp"
  const filename = `${path.basename(path.dirname(filePath))}-${path.basename(filePath)}`;
  const asset = await client.assets.upload('image', createReadStream(filePath), { filename });
  return { _type: 'image', asset: { _type: 'reference', _ref: asset._id } };
}

async function main() {
  const projects = sortForDisplay(PROJECTS);
  const imageCount = projects.reduce((total, { images }) => total + images.length, 0);
  const { projectId, dataset } = client.config();
  console.log(`Target: ${projectId}/${dataset}`);
  console.log(`Source: ${projects.length} projects, ${imageCount} photos`);

  const problems = findProblems(projects);
  if (problems.length > 0) {
    throw new Error(`Fix these first:\n- ${problems.join('\n- ')}`);
  }

  const { migrated, conflicts } = await client.fetch<{ migrated: boolean; conflicts: string[] }>(
    `{
      "migrated": count(*[_id == $markerId]) > 0,
      "conflicts": *[_type == "project" && slug.current in $slugs]._id
    }`,
    { markerId: MIGRATION_MARKER_ID, slugs: projects.map(({ slug }) => slug) }
  );
  if (migrated) {
    console.log('Already migrated. Nothing to do; edit projects in the Studio.');
    return;
  }
  if (conflicts.length > 0) {
    throw new Error(`Sanity already has projects with these slugs:\n- ${conflicts.join('\n- ')}`);
  }
  if (CHECK_ONLY) {
    console.log('Check passed. Nothing was written. (Drafts are only checked when logged in.)');
    return;
  }

  const transaction = client.transaction();
  for (const [index, project] of projects.entries()) {
    const { slug, category, location, year, duration } = project;
    console.log(`[${index + 1}/${projects.length}] ${slug}`);

    const [mainImage, ...gallery] = await Promise.all(project.images.map(uploadImage));
    transaction.create({
      _id: `project-${slug}`,
      _type: 'project',
      title: localized(slug, 'title'),
      slug: { _type: 'slug', current: slug },
      description: localized(slug, 'description'),
      category,
      location,
      year,
      duration: { en: duration },
      mainImage,
      gallery: gallery.map((image, i) => ({ ...image, _key: `image-${i + 2}` })),
      // Steps of 10 leave room to place new projects in between
      order: (index + 1) * 10,
      isPublished: true,
    });
  }
  transaction.create({
    _id: MIGRATION_MARKER_ID,
    _type: 'portfolioMigration',
    projectCount: projects.length,
  });
  await transaction.commit();

  console.log(`Done: ${projects.length} projects and ${imageCount} photos are in Sanity.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
