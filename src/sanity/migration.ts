// Written in the same transaction as the migrated projects. Until it exists the
// site shows the projects in src/data/projects.ts; afterwards Sanity is the only
// source, so deleting or hiding a project in the Studio removes it from the site.
// No "." in the ID: Sanity hides dotted IDs from unauthenticated reads.
export const MIGRATION_MARKER_ID = 'portfolioMigration';
