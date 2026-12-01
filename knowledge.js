/* Dependency-free SVG graph. Static reading pages remain available without JS. */
(async () => {
 const $ = id => document.getElementById(id);
 const svg = $('knowledge-graph');
 if (!svg) return;
 try {
  const response = await fetch('assets/knowledge.json');
  if (!response.ok) throw Error('Graph data unavailable');
  const {nodes, links} = await response.json();
  const byId = new Map(nodes.map(n => [n.id,n]));
  const root = nodes.find(n => n.kind === 'root');
  const hubs = nodes.filter(n => n.kind === 'hub');
  const adjacent = new Map(nodes.map(n => [n.id,new Set()]));
  links.forEach(l => { adjacent.get(l.source).add(l.target); adjacent.get(l.target).add(l.source); });
  function descendants(id, visited = new Set()) {
   if (visited.has(id)) return visited;
   visited.add(id);
   if (byId.get(id).kind !== 'paper') links.filter(l => l.source === id).forEach(l => descendants(l.target,visited));
   return visited;
  }
  hubs.forEach((hub,i) => {
   descendants(hub.id).forEach(id => {byId.get(id).group=i;});
  });
  const NS='http://www.w3.org/2000/svg';
  function element(name, attributes, parent=svg) {
   const el=document.createElementNS(NS,name);
   for (const [key,value] of Object.entries(attributes)) el.setAttribute(key,value);
   parent.append(el); return el;
  }
  const scene=element('g',{}), edgeLayer=element('g',{},scene), nodeLayer=element('g',{},scene);
  const edgePairs=new Set();
  const edges=links.filter(l => {const k=[l.source,l.target].sort().join(':');if(edgePairs.has(k))return false;edgePairs.add(k);return true;});
  edges.forEach(l => {l.a=byId.get(l.source);l.b=byId.get(l.target);l.el=element('line',{'class':'graph-edge'},edgeLayer);});
  let selected=null, visible=new Set(nodes.map(n=>n.id)), energy=1, paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let zoom=1, pan={x:0,y:0}, drag=null, frame;
  const reduced=paused;
  const radius=n=>({root:15,hub:12,topic:8,paper:4.5}[n.kind]);
  nodes.forEach((n,i) => {
   const angle=(n.group??0)*Math.PI*2/3-Math.PI/2;
   const jitter=(i*2.399963);
   const distance=n.kind==='hub'?160:n.kind==='topic'?230:310;
   n.x=n===root?500:500+Math.cos(angle)*distance+Math.cos(jitter)*85;
   n.y=n===root?340:340+Math.sin(angle)*distance*.7+Math.sin(jitter)*70;
   n.vx=n.vy=0;
   n.el=element('g',{'class':`graph-node ${n.kind}`, 'data-group':n.group??'root'},nodeLayer);
   const title=element('title',{},n.el);title.textContent=n.title;
   element('circle',{r:radius(n)},n.el);
   n.text=element('text',{x:radius(n)+6,y:4},n.el);n.text.textContent=n.label.length>28?n.label.slice(0,27)+'…':n.label;
   n.el.addEventListener('pointerdown',event=>{event.stopPropagation();svg.setPointerCapture(event.pointerId);drag={node:n,startX:event.clientX,startY:event.clientY,moved:false};});
  });
  function linkTo(n) {const a=document.createElement('a');a.href=n.url;a.textContent=n.title;return a;}
  function select(n) {
   selected=n;const panel=$('graph-detail');panel.replaceChildren();
   const label=document.createElement('p');label.className='eyebrow';label.textContent={root:'KNOWLEDGE PLANET',hub:'RESEARCH AREA',topic:'TOPIC',paper:'READING NOTE'}[n.kind];
   const title=document.createElement('h2');title.textContent=n.title;
   const summary=document.createElement('p');summary.textContent=n.summary_en||'Follow the links to explore related topics and papers.';
   const open=linkTo(n);open.className='note-open';open.textContent='Read note';
   const heading=document.createElement('h3');heading.textContent=`Connections (${adjacent.get(n.id).size})`;
   const ul=document.createElement('ul');
   adjacent.get(n.id).forEach(id=>{const li=document.createElement('li');li.append(linkTo(byId.get(id)));ul.append(li);});
   panel.append(label,title,summary,open,heading,ul);render();
  }
  function render() {
   scene.setAttribute('transform',`translate(${pan.x} ${pan.y}) translate(500 340) scale(${zoom}) translate(-500 -340)`);
   nodes.forEach(n=>{
    n.el.setAttribute('transform',`translate(${n.x} ${n.y})`);
    n.el.style.display=visible.has(n.id)?'':'none';
    n.el.classList.toggle('active',selected===n);
    n.el.classList.toggle('neighbor',Boolean(selected&&adjacent.get(selected.id).has(n.id)));
   });
   edges.forEach(l=>{
    for(const [key,value] of Object.entries({x1:l.a.x,y1:l.a.y,x2:l.b.x,y2:l.b.y})) l.el.setAttribute(key,value);
    l.el.style.display=visible.has(l.source)&&visible.has(l.target)?'':'none';
    l.el.classList.toggle('active',Boolean(selected&&(l.source===selected.id||l.target===selected.id)));
   });
  }
  function tick() {
   frame=null;
   if(!paused&&energy>.006) {
    for(let i=0;i<nodes.length;i++) for(let j=i+1;j<nodes.length;j++) {
     const a=nodes[i],b=nodes[j];const dx=a.x-b.x,dy=a.y-b.y,d2=dx*dx+dy*dy+50;
     const f=190*energy/d2;a.vx+=dx*f;a.vy+=dy*f;b.vx-=dx*f;b.vy-=dy*f;
    }
    edges.forEach(l=>{const dx=l.b.x-l.a.x,dy=l.b.y-l.a.y,d=Math.hypot(dx,dy)||1;const f=(d-(l.a.kind==='paper'&&l.b.kind==='paper'?85:90))*.006*energy; l.a.vx+=dx/d*f;l.a.vy+=dy/d*f;l.b.vx-=dx/d*f;l.b.vy-=dy/d*f;});
    nodes.forEach(n=>{
     if(n===root){n.x=500;n.y=340;return;}
     if(drag?.node===n)return;
     n.vx=(n.vx+(500-n.x)*.0006*energy)*.82;n.vy=(n.vy+(340-n.y)*.0006*energy)*.82;
     n.x=Math.max(25,Math.min(975,n.x+n.vx));n.y=Math.max(25,Math.min(645,n.y+n.vy));
    });
    energy*=.987;render();frame=requestAnimationFrame(tick);
   }
  }
  function run(){if(!frame&&!paused)frame=requestAnimationFrame(tick);}
  function point(event) {const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;return p.matrixTransform(svg.getScreenCTM().inverse());}
  svg.addEventListener('pointerdown',event=>{svg.setPointerCapture(event.pointerId);drag={start:point(event),pan:{...pan},startX:event.clientX,startY:event.clientY};});
  svg.addEventListener('pointermove',event=>{
   if(!drag)return;
   if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>4)drag.moved=true;
   const p=point(event);
   if(drag.node){drag.node.x=(p.x-pan.x-500)/zoom+500;drag.node.y=(p.y-pan.y-340)/zoom+340;energy=.3;run();}
   else {pan.x=drag.pan.x+p.x-drag.start.x;pan.y=drag.pan.y+p.y-drag.start.y;}
   render();
  });
  svg.addEventListener('pointerup',()=>{if(drag?.node&&!drag.moved)select(drag.node);drag=null;});
  svg.addEventListener('pointercancel',()=>{drag=null;});
  function scale(f){zoom=Math.max(.35,Math.min(4,zoom*f));render();}
  svg.addEventListener('wheel',event=>{event.preventDefault();scale(event.deltaY<0?1.1:1/1.1);},{passive:false});
  $('graph-zoom-in').onclick=()=>scale(1.25);$('graph-zoom-out').onclick=()=>scale(.8);
  function filter(){
   const query=$('graph-search').value.trim().toLowerCase();
   const group=$('graph-group').value;
   const allowed=group?descendants(group):new Set(nodes.map(n=>n.id));
   visible=new Set(nodes.filter(n=>allowed.has(n.id)&&[n.title,n.label,n.authors,n.summary,n.summary_en,...n.tags].join(' ').toLowerCase().includes(query)).map(n=>n.id));
   document.querySelectorAll('#knowledge-list li').forEach(li=>{li.hidden=!visible.has(li.dataset.node);});
   $('graph-status').textContent=`${visible.size} / ${nodes.length} nodes · ${nodes.filter(n=>n.kind==='paper').length} papers · ${links.length} directed links`;
   render();
  }
  document.addEventListener('journal:filter',filter);
  $('graph-reset').onclick=()=>{zoom=1;pan={x:0,y:0};select(root);render();};
  function pauseLabel(){$('graph-pause').textContent=paused?'Resume layout':'Pause layout';$('graph-pause').setAttribute('aria-pressed',String(paused));}
  $('graph-pause').onclick=()=>{paused=!paused;if(!paused){energy=.5;run();}pauseLabel();};
  // Reduced-motion visitors get the deterministic initial arrangement.
  if(reduced)paused=true;
  pauseLabel();filter();run();
 } catch(error) {
  $('graph-status').textContent='The graph could not be loaded. Browse research notes in the post list below.';
  console.error(error);
 }
})();
