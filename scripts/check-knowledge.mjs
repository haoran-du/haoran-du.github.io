import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const data=JSON.parse(await readFile(new URL('../assets/knowledge.json',import.meta.url),'utf8'));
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
  assert(page.includes('class="note-metadata"'), `Missing metadata block: ${note.id}`);
  for (const [field, value] of Object.entries(note.metadata)) {
    assert(page.includes(`<dt>${field === 'Date' ? 'Publication date' : field}</dt>`), `Missing metadata row: ${note.id}/${field}`);
    if (field === 'DOI') assert(page.includes(`href="https://doi.org/${value}"`), `DOI must stay clickable: ${note.id}`);
  }
  const topicParents = data.links.filter(l => l.target === note.id && nodes.get(l.source).kind === 'topic');
  assert.equal(topicParents.length, 1, `Paper must belong to one primary topic cluster: ${note.id}`);
}
console.log('Verified separate metadata fields and primary-topic membership for every paper.');
