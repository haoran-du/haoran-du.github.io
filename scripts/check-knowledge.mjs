import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
const data=JSON.parse(await readFile(new URL('../assets/knowledge.json',import.meta.url),'utf8'));
if (!data.nodes.length) {
  assert.deepEqual(data.links, []);
  const files = await readdir(new URL('../', import.meta.url));
  assert(!files.some(name => /^note-[a-f0-9]{16}\.html$/.test(name)), 'Unpublished note pages must be removed');
  const blog = await readFile(new URL('../blog.html', import.meta.url),'utf8');
  assert(!blog.includes('href="note-'));
  const posts = JSON.parse(await readFile(new URL('../site/posts.json', import.meta.url),'utf8'));
  const notes = posts.filter(post => post.category === 'Research note');
  assert.equal(blog.includes('No research notes are currently available.'), !notes.length);
  for (const note of notes) {
    assert(note.title.startsWith('Note: '));
    assert(blog.includes(`href="blog-${note.slug}.html"`));
    const html = await readFile(new URL(`../blog-${note.slug}.html`, import.meta.url),'utf8');
    assert(html.includes(`Updated <time datetime="${note.date}">`));
  }
  console.log('Verified empty graph and no public Obsidian pages.');
  process.exit(0);
}
const nodes=new Map(data.nodes.map(n=>[n.id,n]));
assert.equal(nodes.size,data.nodes.length,'Node IDs must be unique');
assert.equal(data.nodes.filter(n=>n.kind==='root').length,1);
const edges=new Set();
for(const link of data.links){
 assert(nodes.has(link.source)&&nodes.has(link.target),'Every link must resolve');
 const key=`${link.source}:${link.target}`;
 assert(!edges.has(key),'No duplicate directed links');edges.add(key);
}
const root=data.nodes.find(n=>n.kind==='root');
const reached=new Set();
function visit(id){if(reached.has(id))return;reached.add(id);for(const l of data.links)if(l.source===id)visit(l.target);}
visit(root.id);
assert.equal(reached.size,nodes.size,'Every note must be reachable from Knowledge Planet');
for(const n of data.nodes){
 const page=await readFile(new URL(`../${n.url}`,import.meta.url),'utf8');
 assert(!/zotero:\/\/|file:\/\/|\/home\/|<script[^>]*>[^<]+/i.test(n.html),'No local-only links or executable inline markup');
 assert(!page.includes('class="note-backlinks"') && !page.includes('<h2>Linked notes</h2>'), 'Linked notes footer must not be rendered');
}
console.log(`Verified ${nodes.size} reachable nodes, ${edges.size} directed links; note footers omitted.`);

for (const note of data.nodes.filter(n => n.kind === 'paper')) {
  const page = await readFile(new URL(`../${note.url}`, import.meta.url), 'utf8');
  assert(note.title.startsWith('Note: ') && note.label.startsWith('Note: '), 'Research titles must identify themselves as notes');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(note.modified), 'Notes must have an update date');
  assert(page.includes(`Updated <time datetime="${note.modified}">`), 'Article must display the note update date');
  assert(page.includes('class="post-body note-body"') && page.includes('container blog-post reading-note'), 'Notes share conference article styles');
  assert(page.includes('class="note-metadata"'), `Missing metadata block: ${note.id}`);
  for (const [field, value] of Object.entries(note.metadata)) {
    assert(page.includes(`<dt>${field === 'Date' ? 'Publication date' : field}</dt>`), `Missing metadata row: ${note.id}/${field}`);
    if (field === 'DOI') assert(page.includes(`href="https://doi.org/${value}"`), `DOI must stay clickable: ${note.id}`);
  }
  const topicParents = data.links.filter(l => l.target === note.id && nodes.get(l.source).kind === 'topic');
  assert.equal(topicParents.length, 1, `Paper must belong to one primary topic cluster: ${note.id}`);
}
console.log('Verified separate metadata fields and primary-topic membership for every paper.');
