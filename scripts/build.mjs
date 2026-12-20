import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFile(path.join(root, file), 'utf8');
const config = JSON.parse(await read('site/config.json'));
const publications = JSON.parse(await read('publications.json')).sort((a, b) => b.year - a.year);
const posts = JSON.parse(await read('site/posts.json'));
const knowledge = JSON.parse(await read('assets/knowledge.json'));
const news = JSON.parse(await read('site/news.json')).sort((a,b) => b.date.localeCompare(a.date)); 
if (!Array.isArray(posts)) throw new Error('site/posts.json must contain an array');
const slugs = new Set();
for (const post of posts) {
  if (!/^[a-z][a-z0-9-]*$/.test(post.slug) || slugs.has(post.slug)) throw new Error(`Invalid or duplicate post slug: ${post.slug}`);
  if (!post.title?.trim() || !post.summary?.trim()) throw new Error(`Missing title or summary for post: ${post.slug}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(post.date) || new Date(`${post.date}T00:00:00Z`).toISOString().slice(0, 10) !== post.date) throw new Error(`Invalid post date: ${post.slug}`);
  slugs.add(post.slug);
}
posts.sort((a, b) => b.date.localeCompare(a.date));
const dateLabel = (date) => new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
const layout = await read('site/layout.html');
// Change asset URLs when their content changes so cached Pages styles stay current.
const assetUrl = async (file) => `${file}?v=${createHash('sha256').update((await read(file)).replace(/\r\n/g, '\n')).digest('hex').slice(0, 12)}`;
const assets = { 'asset.stylesheet': await assetUrl('style.css'), 'asset.script': await assetUrl('scripts.js'), 'asset.theme': await assetUrl('theme.js'), 'asset.graph': await assetUrl('knowledge.js') };
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const doi = (value = '') => {
  const clean = value.trim().replace(/^doi:\s*/i, '').replace(/^https?:\/\/doi\.org\//i, '');
  return clean ? `https://doi.org/${clean}` : '';
};
const papers = publications.map((pub) => `<article class="publication" data-year="${escape(pub.year)}">
  <div class="study-copy">
    <div class="record-date eyebrow">${escape(pub.year)}${pub.status && pub.status.toLowerCase() !== 'published' ? `<span class="publication-status">${escape(pub.status)}</span>` : ''}</div>
    <h3>${escape(pub.title)}</h3>
    <p>${escape(pub.authors)}</p>
    <p class="venue">${escape(pub.venue)}</p>
  </div>
  <div class="publication-body">
    ${pub.image ? `<a class="publication-figure" href="${escape(pub.image)}" aria-label="Open full-size figure for ${escape(pub.title)}"><img class="publication-image" src="${escape(pub.image)}" alt="Figure accompanying ${escape(pub.title)}" loading="lazy" width="512" height="288"></a>` : ''}
    ${pub.summary ? `<details class="paper-summary"><summary>Summary</summary><p class="publication-summary">${escape(pub.summary)}</p></details>` : ''}
    <div class="publication-links">${pub.doi ? `<a class="doi" href="${escape(doi(pub.doi))}">DOI: ${escape(pub.doi.replace(/^https?:\/\/doi\.org\//i, '').replace(/^doi:\s*/i, ''))} <span aria-hidden="true">↗</span></a>` : ''}${pub.github ? `<span class="repository-link"><a class="code-link" href="${escape(pub.github)}">GitHub: ${escape(new URL(pub.github).pathname.split('/').filter(Boolean).pop())}</a></span>` : ''}</div>${pub.note ? `<p>${escape(pub.note)}</p>` : ''}
  </div>
</article>`).join('\n');
const postCategories = new Map([
  ['Conference presentation', 'Conference slides'],
  ['Research note', 'Research notes'],
  ['Tutorial', 'Practical tutorials'],
  ['Course material', 'Teaching materials']
]);
for (const post of posts) {
  const category = post.category || 'Note';
  if (!postCategories.has(category)) postCategories.set(category, category);
}
const researchNotes = knowledge.nodes.filter(n => n.kind === 'paper');
const hubs = knowledge.nodes.filter(n => n.kind === 'hub');
const nodeMap = new Map(knowledge.nodes.map(n => [n.id, n]));
const memberships = new Map(knowledge.nodes.map(n => [n.id, new Set()]));
for (const hub of hubs) {
  const seen = new Set();
  function visit(id) {
    if (seen.has(id)) return;
    seen.add(id); memberships.get(id).add(hub.id);
    if (nodeMap.get(id).kind !== 'paper') knowledge.links.filter(l => l.source === id).forEach(l => visit(l.target));
  }
  visit(hub.id);
}
const postTopics = new Map([...new Set(posts.map(p => p.topic).filter(Boolean))].map((label, i) => [label, 'post-topic-' + i]));
const entries = [
  ...posts.map(p => ({...p, url: `blog-${p.slug}.html`, updated: p.category === 'Research note',
    groups:postTopics.get(p.topic), search: [p.title, p.summary, p.author, p.slug, p.topic].join(' ')})),
  ...researchNotes.map(n => ({title:n.title, date:n.modified, updated:true, summary:n.summary_en || n.summary, category:'Research note', url:n.url, node:n.id,
    search:[n.title,n.label,n.authors,n.summary,n.summary_en,...n.tags].join(' '), groups:[...memberships.get(n.id)].join(' ')}))
];
const categoryCounts = new Map([...postCategories].map(([key]) => [key, entries.filter(e => e.category === key).length]));
const postFilters = [...postCategories].map(([value, label]) => `<option value="${escape(value)}">${escape(label)} (${categoryCounts.get(value)})</option>`).join('\n');
const postList = entries.map(entry => `<article class="blog-entry" data-category="${escape(entry.category)}" data-search="${escape(entry.search)}" data-groups="${entry.groups || ''}"${entry.node ? ` data-node="${entry.node}"` : ''}>
  <div class="post-meta"><span>${escape(postCategories.get(entry.category) || entry.category)}</span>${entry.date ? `<time datetime="${escape(entry.date)}">${entry.updated ? 'Updated ' : ''}${dateLabel(entry.date)}</time>` : '<span>Working note</span>'}</div>
  <div><h3><a href="${entry.url}">${escape(entry.title)}</a></h3>${entry.category === 'Conference presentation' ? '' : `<p>${escape(entry.summary)}</p>`}</div>
</article>`).join('\n');
const newsDate = date => new Intl.DateTimeFormat('en-US', {month:'short', ...(date.length === 10 ? {day:'numeric'} : {}), year:'numeric', timeZone:'UTC'}).format(new Date(`${date.length === 7 ? date + '-01' : date}T00:00:00Z`));
for (const item of news) {
  for (const date of [item.date, ...(item.endDate ? [item.endDate] : [])]) {
    const fullDate = date.length === 7 ? date + '-01' : date;
    if (!/^\d{4}-\d{2}(?:-\d{2})?$/.test(date) || new Date(`${fullDate}T00:00:00Z`).toISOString().slice(0,date.length) !== date) throw new Error(`Invalid news date: ${date}`);
  }
  if (!item.text?.trim() || (item.endDate && item.endDate < item.date)) throw new Error('Invalid news entry');
}
const renderNews = items => `<ol class="news-list">${items.map(item => `<li class="news-item"><div class="news-date"><time datetime="${item.date}">${newsDate(item.date)}</time>${item.endDate ? ` <span>–</span> <time datetime="${item.endDate}">${newsDate(item.endDate)}</time>` : ''}</div><p>${escape(item.text)}${item.url ? ` <a href="${escape(item.url)}">${escape(item.linkLabel || 'Read more')}</a>` : ''}</p></li>`).join('')}</ol>`;
let stale = false;
const files = new Set();
const ids = new Set();
async function output(file, html) {
  if (process.argv.includes('--check')) {
    const existing = await read(file).catch(() => '');
    if (existing.replace(/\r\n/g, '\n') !== html.replace(/\r\n/g, '\n')) {
      console.error(`Out of date: ${file}. Run npm run build.`);
      stale = true;
    }
  } else {
    await writeFile(path.join(root, file), html);
    console.log(`Built ${file}`);
  }
}
async function buildPage(page, content, extra = {}) {
  if (!/^[a-z][a-z0-9-]*\.html$/.test(page.file) || !/^[a-z][a-z0-9-]*$/.test(page.id)) throw new Error(`Invalid page path: ${page.file}`);
  if (files.has(page.file)) throw new Error(`Duplicate page file: ${page.file}`);
  files.add(page.file);
  const tokens = {
    ...assets,
    ...Object.fromEntries(Object.entries(config).filter(([, value]) => typeof value === 'string').map(([key, value]) => [`site.${key}`, escape(value)])),
    ...Object.fromEntries(Object.entries(page).map(([key, value]) => [`page.${key}`, escape(value)])),
    'page.assets': '',
    'page.canonical': escape(`${config.url.replace(/\/$/, '')}/${page.file === 'index.html' ? '' : page.file}`),
    navigation: config.pages.map((item) => `<a href="${escape(item.file)}"${item.id === page.id ? ' aria-current="page"' : ''}>${escape(item.label)}</a>`).join('\n'),
    publications: papers,
    posts: postList,
    postFilters,
    'news.all': renderNews(news),
    'site.taglineParts': config.tagline.split(' | ').map(part => `<span>${escape(part)}</span>`).join(''),
    'knowledge.count': knowledge.nodes.filter(n => n.kind !== 'paper').length,
    'knowledge.groups': [...postTopics].map(([title,id]) => `<option value="${id}">${escape(title)}</option>`).join('') + hubs.map(n => `<option value="${n.id}">${escape(n.title)}</option>`).join(''),
    'knowledge.list': knowledge.nodes.filter(n => n.kind !== 'paper').map(n => `<li data-node="${n.id}"><a href="${n.url}">${escape(n.title)}</a></li>`).join('\n'),
    ...extra
  };
  const render = (template) => template.replace(/\{\{([\w.-]+)\}\}/g, (_, key) => {
    if (!(key in tokens)) throw new Error(`Unknown template value: ${key}`);
    return tokens[key];
  });
  if (page.file === 'blog.html') {
    tokens['knowledge.panel'] = knowledge.nodes.length
      ? `<details class="knowledge graph-explorer" id="graph-explorer" open>
          <summary><span>Explore research notes</span><span class="muted">Graph view</span></summary>
          ${render(await read('site/graph.html'))}
        </details><script src="${assets['asset.graph']}" defer></script>`
      : '';
  }
  tokens.content = render(content);
  await output(page.file, `${render(layout).trim()}\n`);
}
for (const page of config.pages) {
  if (ids.has(page.id)) throw new Error(`Duplicate page: ${page.id}`);
  ids.add(page.id);
  await buildPage(page, await read(`site/pages/${page.id}.html`));
}
for (const post of posts) {
  const measurement = post.layout === 'measurement';
  let content = await read(`site/posts/${post.slug}.html`);
  const contents = [];
  if (measurement) {
    content = content.replace('{{question}}', escape(post.summary)).replace(/<h2>([^<]+)<\/h2>/g, (_, heading) => {
      const id = heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
      contents.push(`<li><a href="#${id}">${heading}</a></li>`);
      return `<h2 id="${id}">${heading}</h2>`;
    });
  }
  await buildPage({ id: 'blog', file: `blog-${post.slug}.html`, title: `${post.title} | ${config.name}`, description: post.summary }, await read(measurement ? 'site/measurement.html' : 'site/post.html'), {
    'page.assets': measurement ? `<link rel="stylesheet" href="${await assetUrl('measurement.css')}"><script src="${await assetUrl('measurement.js')}" defer></script>` : '',
    'post.topic': escape(post.topic),
    'post.contents': contents.join(''),
    'post.title': escape(post.title),
    'post.author': escape(post.author || config.name),
    'post.summary': escape(post.summary),
    'post.category': escape(post.category || 'Note'),
    'post.dateAction': post.category === 'Research note' ? 'Updated' : 'Published',
    'post.date': escape(post.date),
    'post.dateLabel': dateLabel(post.date),
    'post.content': content
  });
}
for (const note of knowledge.nodes) {
  const metadata = Object.entries(note.metadata || {}).map(([key, value]) => {
    const label = key === 'Date' ? 'Publication date' : key;
    const content = key === 'DOI' && /^10\.\d{4,9}\//.test(value) ? `<a href="https://doi.org/${escape(value)}">${escape(value)}</a>` : escape(value);
    return `<div><dt>${escape(label)}</dt><dd>${content}</dd></div>`;
  }).join('');
  await buildPage({ id: 'blog', file: note.url, title: `${note.title} | ${config.name}`, description: note.summary_en || note.summary || note.title },
    `<link rel="stylesheet" href="assets/vendor/katex/katex.min.css"><script src="assets/vendor/katex/katex.min.js" defer></script><script src="assets/vendor/katex/contrib/auto-render.min.js" defer></script><script src="note-math.js" defer></script><article class="container blog-post reading-note">
    <header class="page-heading">
      <a class="post-back" href="blog.html">← All posts</a>
      <p class="post-meta">${note.kind === 'paper' ? 'Research note' : 'Research topic'}</p>
      <h1>${escape(note.title)}</h1>
      <p class="post-meta">Notes by ${escape(config.name)} · Updated <time datetime="${note.modified}">${dateLabel(note.modified)}</time></p>
    </header>
    <div class="post-body note-body">
    ${metadata ? `<dl class="note-metadata" aria-label="Paper details">${metadata}</dl>` : ''}
    <aside class="presentation-note note-notice"><p>Personal reading notes and summaries of the cited research. The original work belongs to its authors; consult the source paper for the full findings.</p></aside>
    ${note.html.replace(/^<h2>.*?<\/h2>\s*/, '')}</div>
    </article>`);
}
// Keep existing bookmarks useful after a page is consolidated.
for (const redirect of config.redirects ?? []) {
  if (!/^[a-z][a-z0-9-]*\.html$/.test(redirect.file) || files.has(redirect.file)) throw new Error(`Invalid redirect path: ${redirect.file}`);
  files.add(redirect.file);
  const target = redirect.target === 'cv' ? config.cv : redirect.target;
  const canonical = new URL(target, `${config.url}/`).href;
  await output(redirect.file, `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(redirect.label)} | ${escape(config.name)}</title>
  <meta http-equiv="refresh" content="0; url=${escape(target)}">
  <meta name="robots" content="noindex">
  <link rel="canonical" href="${escape(canonical)}">
</head>
<body><p>This content has moved. <a href="${escape(target)}">${escape(redirect.label)}</a>.</p></body>
</html>
`);
}
if (stale) process.exitCode = 1;
else if (process.argv.includes('--check')) console.log(`All ${config.pages.length} pages, ${posts.length} blog posts, and ${(config.redirects ?? []).length} redirects are up to date.`);
