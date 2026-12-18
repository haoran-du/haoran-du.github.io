import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(await readFile(path.join(root, 'site/config.json'), 'utf8'));
const publications = JSON.parse(await readFile(path.join(root, 'publications.json'), 'utf8'));
const posts = JSON.parse(await readFile(path.join(root, 'site/posts.json'), 'utf8'));
const knowledge = JSON.parse(await readFile(path.join(root, 'assets/knowledge.json'), 'utf8'));
const pageRecords = [...config.pages, ...knowledge.nodes.map(n => ({ id: 'blog', file: n.url })), ...posts.map((post) => ({ id: 'blog', file: `blog-${post.slug}.html` }))];
const pages = new Map(await Promise.all(pageRecords.map(async (page) => [page.file, await readFile(path.join(root, page.file), 'utf8')])));
let links = 0;
for (const [file, html] of pages) {
  assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1, `${file}: expected one h1`);
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1, `${file}: expected one current navigation link`);
  const activeId = pageRecords.find((page) => page.file === file).id;
  const activeFile = config.pages.find((page) => page.id === activeId).file;
  assert(html.includes(`href="${activeFile}" aria-current="page"`), `${file}: incorrect active navigation`);
  assert.equal(html.split(`href="${config.cv}"`).length - 1, 1, `${file}: CV should appear only once`);
  assert(!/\{\{[\w.-]+\}\}/.test(html), `${file}: unresolved template token`);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, `${file}: duplicate element IDs`);
  for (const image of html.matchAll(/<img\b[^>]*>/g)) assert(/\balt="[^"]*"/.test(image[0]), `${file}: image missing alt`);
  for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const url = match[1];
    if (/^(?:https?:|mailto:|data:)/.test(url)) continue;
    const [targetFile, hash] = url.split('#');
    const target = targetFile.split('?')[0] || file;
    assert((await stat(path.join(root, target))).isFile(), `${file}: missing target ${target}`);
    if (hash && target.endsWith('.pdf')) {
      assert(/^page=[1-9]\d*$/.test(hash), `${file}: invalid PDF page link ${url}`);
    } else if (hash) {
      assert(pages.get(target)?.includes(`id="${hash}"`), `${file}: missing anchor ${url}`);
    }
    links++;
  }
}
const papersPage = pages.get('publications.html');
assert.equal((papersPage.match(/class="publication"/g) ?? []).length, publications.length, 'Every publication must be included in static HTML');
for (const pub of publications) assert(papersPage.includes(pub.doi), `Missing DOI: ${pub.doi}`);
const blogPage = pages.get('blog.html');
assert.equal((blogPage.match(/class="blog-entry"/g) ?? []).length, posts.length + knowledge.nodes.filter(n => n.kind === 'paper').length, 'Every article and research note must appear in the unified listing');
for (const post of posts) assert(blogPage.includes(`href="blog-${post.slug}.html"`), `Missing blog post link: ${post.slug}`);
for (const redirect of config.redirects ?? []) {
  const target = redirect.target === 'cv' ? config.cv : redirect.target;
  const html = await readFile(path.join(root, redirect.file), 'utf8');
  assert(html.includes(`content="0; url=${target}"`), `Incorrect redirect: ${redirect.file}`);
  const [file, hash] = target.split('#');
  assert((await stat(path.join(root, file))).isFile(), `Missing redirect destination: ${file}`);
  if (hash) assert(pages.get(file)?.includes(`id="${hash}"`), `Missing redirect anchor: ${target}`);
}
console.log(`Verified ${pages.size} pages, ${links} local links/assets, ${publications.length} publications, ${posts.length} blog posts, and ${(config.redirects ?? []).length} redirects.`);

for (const note of knowledge.nodes.filter(n => n.kind === 'paper')) assert(blogPage.includes(`data-node="${note.id}"`) && blogPage.includes(`href="${note.url}"`), `Research note missing from journal: ${note.id}`);

const news = JSON.parse(await readFile(path.join(root,'site/news.json'),'utf8')).sort((a,b)=>b.date.localeCompare(a.date));
assert(!pages.get('index.html').includes('class="news-item"'), 'Home should not list news');
const archive = pages.get('news.html');
assert.equal((archive.match(/class="news-item"/g)||[]).length, news.length, 'News includes every item');
for (const item of news) assert(archive.includes(`datetime="${item.date}"`), 'Missing news date');
console.log(`Verified ${news.length} milestones on the dedicated News page.`);
