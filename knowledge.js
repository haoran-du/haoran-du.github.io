/* Hierarchical, force-directed reading graph; all edges come from the vault. */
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
  const topics = nodes.filter(n => n.kind === 'topic');
  const children = new Map(nodes.map(n => [n.id,[]]));
  const parent = new Map();
  const adjacent = new Map(nodes.map(n => [n.id,new Set()]));
  const levels = {root:0,hub:1,topic:2,paper:3};
  for (const l of links) {
   adjacent.get(l.source).add(l.target); adjacent.get(l.target).add(l.source);
   if (levels[byId.get(l.target).kind] === levels[byId.get(l.source).kind]+1) {
    children.get(l.source).push(byId.get(l.target)); parent.set(l.target,byId.get(l.source));
   }
  }
  function descendants(id, result=new Set()) {
   if(result.has(id))return result;
   result.add(id); children.get(id).forEach(n=>descendants(n.id,result));return result;
  }
  // Give each topic its own branch and paper cluster; large hubs get wider sectors.
  let angle=-Math.PI/2;
  const gap=.22, slot=(Math.PI*2-gap*hubs.length)/topics.length;
  root.ax=root.ay=0;
  hubs.forEach((hub,group)=>{
   const branch=children.get(hub.id);
   const mid=angle+slot*branch.length/2;
   hub.ax=Math.cos(mid)*175;hub.ay=Math.sin(mid)*175;
   descendants(hub.id).forEach(id=>{byId.get(id).group=group;});
   branch.forEach((topic,i)=>{
    const theta=angle+slot*(i+.5);
    topic.ax=Math.cos(theta)*425;topic.ay=Math.sin(theta)*425;
    children.get(topic.id).forEach((paper,j)=>{
     const a=j*2.399963+theta, r=46+13*Math.sqrt(j);
     paper.ax=topic.ax+Math.cos(a)*r;paper.ay=topic.ay+Math.sin(a)*r;
    });
   });
   angle+=slot*branch.length+gap;
  });
  const NS='http://www.w3.org/2000/svg';
  function element(name,attributes,parentNode=svg) {
   const el=document.createElementNS(NS,name);
   for(const [key,value] of Object.entries(attributes))el.setAttribute(key,value);
   parentNode.append(el);return el;
  }
  const scene=element('g',{}), edgeLayer=element('g',{},scene), nodeLayer=element('g',{},scene);
  const pairs=new Set();
  const edges=links.filter(l=>{const key=[l.source,l.target].sort().join(':');if(pairs.has(key))return false;pairs.add(key);return true;});
  edges.forEach(l=>{
   l.a=byId.get(l.source);l.b=byId.get(l.target);
   l.structural=parent.get(l.target)===l.a||parent.get(l.source)===l.b;
   l.length=Math.hypot(l.a.ax-l.b.ax,l.a.ay-l.b.ay);
   l.el=element('line',{'class':`graph-edge ${l.structural?'hierarchy':'related'}`,'vector-effect':'non-scaling-stroke'},edgeLayer);
  });
  let selected=null,hovered=null,visible=new Set(nodes.map(n=>n.id)),matches=new Set(visible);
  let paused=true,energy=1,frame=null,zoom=1,pan={x:0,y:0},drag=null,width=800,height=580,filterKey='';
  let touchInteraction=false,touchTap=null;
  const touchControl=$('graph-interact');
  const touchDevice=navigator.maxTouchPoints>0||matchMedia('(any-pointer: coarse)').matches;
  const scrollTouch=event=>event.pointerType==='touch'&&!touchInteraction;
  function updateTouchMode(){
   svg.classList.toggle('touch-interactive',touchInteraction);
   touchControl.setAttribute('aria-pressed',String(touchInteraction));
   touchControl.textContent=touchInteraction?'Done interacting':'Interact with graph';
   if(touchDevice) $('graph-hint').textContent=touchInteraction
    ? 'Drag nodes or background · Use + / − to zoom · Tap Done to scroll'
    : 'Swipe to scroll · Tap a node to read';
  }
  touchControl.hidden=!touchDevice;
  touchControl.addEventListener('click',()=>{
   if(drag&&svg.hasPointerCapture(drag.pointerId))svg.releasePointerCapture(drag.pointerId);
   drag=null;touchTap=null;hovered=null;touchInteraction=!touchInteraction;updateTouchMode();render();
  });
  updateTouchMode();
  const radius=n=>({root:12,hub:9,topic:6,paper:3.5}[n.kind]);
  nodes.forEach(n=>{
   n.x=n.ax;n.y=n.ay;n.vx=n.vy=0;
   n.el=element('g',{'class':`graph-node ${n.kind}`,'data-node':n.id,'data-parent':parent.get(n.id)?.id||'','data-group':n.group??'root'},nodeLayer);
   element('title',{},n.el).textContent=n.title;
   n.hit=element('circle',{'class':'graph-hit'},n.el);
   n.circle=element('circle',{'class':'graph-dot','vector-effect':'non-scaling-stroke'},n.el);
   n.text=element('text',{},n.el);
   n.text.textContent=n.kind==='paper'?n.label:n.title;
   n.el.addEventListener('pointerenter',event=>{if(event.pointerType==='touch')return;hovered=n;render();});
   n.el.addEventListener('pointerleave',event=>{if(event.pointerType==='touch')return;hovered=null;render();});
   n.el.addEventListener('pointerdown',event=>{
    if(event.button!==0||event.isPrimary===false)return;
    if(scrollTouch(event)){
     // No capture or cancellation: the browser owns scrolling and pinch zoom.
     touchTap={node:n,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,moved:false};
     return;
    }
    if(drag)return;
    event.stopPropagation();svg.setPointerCapture(event.pointerId);
    drag={node:n,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,moved:false};
   });
  });
  function linkTo(n){const a=document.createElement('a');a.href=n.url;a.textContent=n.title;return a;}
  function select(n){
   selected=n;const panel=$('graph-detail');panel.replaceChildren();
   const label=document.createElement('p');label.className='eyebrow';label.textContent={root:'KNOWLEDGE PLANET',hub:'RESEARCH AREA',topic:'TOPIC',paper:'READING NOTE'}[n.kind];
   const title=document.createElement('h2');title.textContent=n.title;
   const summary=document.createElement('p');summary.textContent=n.summary_en||'Follow the links to explore related topics and papers.';
   const open=linkTo(n);open.className='note-open';open.textContent='Read note';
   const heading=document.createElement('h3');heading.textContent=`Connections (${adjacent.get(n.id).size})`;
   const list=document.createElement('ul');
   adjacent.get(n.id).forEach(id=>{const li=document.createElement('li');li.append(linkTo(byId.get(id)));list.append(li);});
   panel.append(label,title,summary,open,heading,list);render();
  }
  function fit(){
   const shown=nodes.filter(n=>visible.has(n.id));if(!shown.length)return;
   const minX=Math.min(...shown.map(n=>n.x)),maxX=Math.max(...shown.map(n=>n.x));
   const minY=Math.min(...shown.map(n=>n.y)),maxY=Math.max(...shown.map(n=>n.y));
   zoom=Math.max(.15,Math.min(1.8,(width-110)/Math.max(220,maxX-minX),(height-120)/Math.max(220,maxY-minY)));
   pan={x:-(minX+maxX)/2*zoom,y:-(minY+maxY)/2*zoom};render();
  }
  function render(){
   scene.setAttribute('transform',`translate(${pan.x} ${pan.y}) scale(${zoom})`);
   const focus=hovered||selected;
   nodes.forEach(n=>{
    n.el.setAttribute('transform',`translate(${n.x} ${n.y})`);
    n.el.style.display=visible.has(n.id)?'':'none';
    n.el.classList.toggle('active',n===focus);
    n.el.classList.toggle('neighbor',Boolean(focus&&adjacent.get(focus.id).has(n.id)));
    n.circle.setAttribute('r',radius(n)/zoom);n.hit.setAttribute('r',Math.max(8,radius(n)+3)/zoom);
   });
   edges.forEach(l=>{
    for(const [key,value] of Object.entries({x1:l.a.x,y1:l.a.y,x2:l.b.x,y2:l.b.y}))l.el.setAttribute(key,value);
    l.el.style.display=visible.has(l.source)&&visible.has(l.target)?'':'none';
    l.el.classList.toggle('active',Boolean(focus&&(l.source===focus.id||l.target===focus.id)));
   });
   // Keep labels readable in screen pixels; suppress collisions rather than clipping names.
   const boxes=[];
   const priority=n=>(n===focus?-2:n===selected?-1:levels[n.kind]);
   const ordered=[...nodes].sort((a,b)=>priority(a)-priority(b));
   ordered.forEach(n=>{
    n.text.style.display='none';
    if(!visible.has(n.id))return;
    const show=n.kind!=='paper'||n===focus||n===selected||(filterKey.split('|')[0]&&matches.has(n.id));
    if(!show)return;
    const label=n.text.textContent;
    const font= n.kind==='root'?15:14;
    n.text.style.fontSize=`${font/zoom}px`;
    const w=Math.min(width-28,label.length*font*.53),h=font+5;
    const x=n.x*zoom+pan.x,y=n.y*zoom+pan.y,r=radius(n)+6;
    const candidates=[{x:x+r,y:y-h/2,anchor:'start',dx:r,dy:font*.35},
     {x:x-r-w,y:y-h/2,anchor:'end',dx:-r,dy:font*.35},
     {x:x-w/2,y:y+r,anchor:'middle',dx:0,dy:r+font},
     {x:x-w/2,y:y-r-h,anchor:'middle',dx:0,dy:-r-4}];
    const box=candidates.find(b=>b.x>=-width/2+8&&b.x+w<=width/2-8&&b.y>=-height/2+8&&b.y+h<=height/2-8&&!boxes.some(o=>b.x<o.x+o.w+5&&b.x+w+5>o.x&&b.y<o.y+o.h+5&&b.y+h+5>o.y));
    if(!box)return;
    boxes.push({...box,w,h});n.text.style.display='';
    n.text.setAttribute('text-anchor',box.anchor);n.text.setAttribute('x',box.dx/zoom);n.text.setAttribute('y',box.dy/zoom);
   });
  }
  function simulate(){
   for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
    const a=nodes[i],b=nodes[j],dx=a.x-b.x,dy=a.y-b.y,d2=dx*dx+dy*dy+30;
    const force=26*energy/d2;a.vx+=dx*force;a.vy+=dy*force;b.vx-=dx*force;b.vy-=dy*force;
   }
   edges.forEach(l=>{
    const dx=l.b.x-l.a.x,dy=l.b.y-l.a.y,d=Math.hypot(dx,dy)||1;
    // Hierarchy holds each branch together; related papers exert only a light pull.
    const force=(d-l.length)*(l.structural?.009:.00015)*energy;
    l.a.vx+=dx/d*force;l.a.vy+=dy/d*force;l.b.vx-=dx/d*force;l.b.vy-=dy/d*force;
   });
   nodes.forEach(n=>{
    if(n.pinned||drag?.node===n){n.vx=n.vy=0;return;}
    const anchor=n.kind==='paper'?.035:.09;
    n.vx=(n.vx+(n.ax-n.x)*anchor*energy)*.7;n.vy=(n.vy+(n.ay-n.y)*anchor*energy)*.7;
    n.x+=n.vx;n.y+=n.vy;
   });energy*=.975;
  }
  function tick(){frame=null;if(paused||energy<.008)return;simulate();render();frame=requestAnimationFrame(tick);}
  function run(){if(!frame&&!paused)frame=requestAnimationFrame(tick);}
  function point(event){const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;return p.matrixTransform(svg.getScreenCTM().inverse());}
  svg.addEventListener('pointerdown',event=>{
   if(event.button!==0||event.isPrimary===false||scrollTouch(event)||drag)return;
   svg.setPointerCapture(event.pointerId);drag={pointerId:event.pointerId,start:point(event),pan:{...pan},startX:event.clientX,startY:event.clientY};
  });
  svg.addEventListener('pointermove',event=>{
   if(scrollTouch(event)){
    if(touchTap?.pointerId===event.pointerId&&Math.hypot(event.clientX-touchTap.startX,event.clientY-touchTap.startY)>10)touchTap.moved=true;
    return;
   }
   if(!drag||drag.pointerId!==event.pointerId)return;
   if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>4)drag.moved=true;
   if(!drag.moved)return;
   const p=point(event);
   if(drag.node){drag.node.x=(p.x-pan.x)/zoom;drag.node.y=(p.y-pan.y)/zoom;drag.node.pinned=true;energy=.25;run();}
   else{pan.x=drag.pan.x+p.x-drag.start.x;pan.y=drag.pan.y+p.y-drag.start.y;}
   render();
  });
  svg.addEventListener('pointerup',event=>{
   if(scrollTouch(event)){
    if(touchTap?.pointerId===event.pointerId&&!touchTap.moved&&Math.hypot(event.clientX-touchTap.startX,event.clientY-touchTap.startY)<=10)select(touchTap.node);
    touchTap=null;return;
   }
   if(drag?.pointerId!==event.pointerId)return;
   if(drag.node&&!drag.moved)select(drag.node);
   drag=null;
  });
  svg.addEventListener('pointercancel',event=>{
   if(drag?.pointerId===event.pointerId)drag=null;
   if(touchTap?.pointerId===event.pointerId)touchTap=null;
  });
  function scale(f,at={x:0,y:0}){
   const next=Math.max(.15,Math.min(4,zoom*f)),ratio=next/zoom;
   pan={x:at.x-(at.x-pan.x)*ratio,y:at.y-(at.y-pan.y)*ratio};zoom=next;render();
  }
  svg.addEventListener('wheel',event=>{if(touchDevice&&!touchInteraction)return;event.preventDefault();scale(event.deltaY<0?1.12:1/1.12,point(event));},{passive:false});
  $('graph-zoom-in').onclick=()=>scale(1.25);$('graph-zoom-out').onclick=()=>scale(.8);
  svg.addEventListener('keydown',event=>{
   if(event.key==='+'||event.key==='=')scale(1.25);
   else if(event.key==='-')scale(.8);
   else if(event.key.toLowerCase()==='r')fit();
   else if(event.key.startsWith('Arrow')){pan.x+=event.key==='ArrowLeft'?35:event.key==='ArrowRight'?-35:0;pan.y+=event.key==='ArrowUp'?35:event.key==='ArrowDown'?-35:0;render();}
   else return;event.preventDefault();
  });
  function filter(){
   const query=$('graph-search').value.trim().toLowerCase(),group=$('graph-group').value;
   const allowed=group?descendants(group):new Set(nodes.map(n=>n.id));
   matches=new Set(nodes.filter(n=>allowed.has(n.id)&&[n.title,n.label,n.authors,n.summary,n.summary_en,...n.tags].join(' ').toLowerCase().includes(query)).map(n=>n.id));
   visible=new Set(matches);
   // Retain ancestors so search results still have a visible branch to their topic.
   for(const id of matches){let n=parent.get(id);while(n){visible.add(n.id);n=parent.get(n.id);}}
   document.querySelectorAll('#knowledge-list li').forEach(li=>{li.hidden=!visible.has(li.dataset.node);});
   const paperCount=nodes.filter(n=>n.kind==='paper'&&matches.has(n.id)).length;
   $('graph-status').textContent=`${paperCount} papers · ${visible.size} nodes · ${topics.length} topic clusters`;
   const next=query+'|'+group;
   if(next!==filterKey){filterKey=next;fit();}else render();
  }
  document.addEventListener('journal:filter',filter);
  $('graph-reset').onclick=()=>{
   nodes.forEach(n=>{n.x=n.ax;n.y=n.ay;n.vx=n.vy=0;n.pinned=false;});
   energy=1;for(let i=0;i<60;i++)simulate();selected=null;hovered=null;fit();run();
  };
  function pauseLabel(){$('graph-pause').textContent=paused?'Resume layout':'Pause layout';$('graph-pause').setAttribute('aria-pressed',String(paused));}
  $('graph-pause').onclick=()=>{paused=!paused;if(!paused){energy=.4;run();}pauseLabel();};
  const resize=()=>{const rect=svg.getBoundingClientRect();if(rect.width<1||rect.height<1)return;width=rect.width;height=rect.height;svg.setAttribute('viewBox',`${-width/2} ${-height/2} ${width} ${height}`);fit();};
  for(let i=0;i<60;i++)simulate();
  new ResizeObserver(resize).observe(svg);
  pauseLabel();filter();resize();run();
 } catch(error) {
  $('graph-status').textContent='The graph could not be loaded. Browse research notes in the post list below.';
  console.error(error);
 }
})();
