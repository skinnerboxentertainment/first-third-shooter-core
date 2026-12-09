import { versionLine } from '../engine/flow.js';

/** Shape of every play/<slug>/meta.json. test/experiences.test.ts enforces it. */
export interface ExperienceMeta {
  readonly title: string;
  readonly description: string;
  /** ISO date (YYYY-MM-DD) the experience was added; newest is listed first. */
  readonly added: string;
  /** Leave the experience out of the gallery. It is still built and reachable by its URL. */
  readonly hidden?: boolean;
}

const metas = import.meta.glob<ExperienceMeta>('../play/*/meta.json', {
  eager: true,
  import: 'default',
});

const stamp = document.querySelector('#build');
if (stamp) {
  const version = typeof __SITE_VERSION__ === 'string' ? `v${__SITE_VERSION__}` : '';
  const designation = typeof __SITE_DESIGNATION__ === 'string' ? __SITE_DESIGNATION__ : '';
  const commit = typeof __BUILD_COMMIT__ === 'string' ? __BUILD_COMMIT__ : '';
  const builtAt = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : undefined;
  const label = [version, designation].filter(Boolean).join(' · ');
  stamp.textContent = [versionLine(label, builtAt), commit].filter(Boolean).join(' · ') || 'dev build';
}

const list = document.querySelector('#list');
if (!list) throw new Error('Gallery markup is missing #list');

const entries = Object.entries(metas)
  .map(([path, meta]) => ({ slug: path.split('/').at(-2) ?? '', meta }))
  .filter(({ meta }) => meta.hidden !== true)
  .sort((a, b) => b.meta.added.localeCompare(a.meta.added));

for (const { slug, meta } of entries) {
  const title = document.createElement('strong');
  title.textContent = meta.title;
  const description = document.createElement('span');
  description.textContent = meta.description;
  const link = document.createElement('a');
  link.href = `./play/${slug}/`;
  link.append(title, description);
  const item = document.createElement('li');
  item.append(link);
  list.append(item);
}
