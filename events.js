(async () => {
  const $=id=>document.getElementById(id);
  const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
  const btn=(text,fn)=>{const b=make('button',text);b.type='button';b.onclick=fn;return b;};
  const link=(text,url)=>{const a=make('a',text);a.href=url;return a;};
  const response=await fetch('/api/events');if(!response.ok)throw Error();
  const events=await response.json(),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());
  const start=e=>e.ranges[0]?.[0]||'',end=e=>e.ranges.at(-1)?.at(-1)||'';
  const past=e=>Boolean(e.archived||(end(e)&&end(e)<today));
  const next=events.filter(e=>start(e)&&!past(e)).sort((a,b)=>start(a).localeCompare(start(b)))[0];
  const recent=events.filter(past).sort((a,b)=>end(b).localeCompare(end(a)))[0];
  let type='All',period=next?'Upcoming':'Past',view='List',day='',month=(next?start(next):recent&&end(recent)||today).slice(0,7),opener;
  const date=iso=>new Date(iso+'T12:00:00'),stamp=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const fmt=(iso,opts)=>date(iso).toLocaleDateString('en-IN',opts);
  function art(e){const box=make('div',null,'art');box.setAttribute('aria-hidden','true');if(e.poster){const img=make('img');img.alt='';img.loading='lazy';img.src=e.poster.startsWith('/')?e.poster:'/assets/events/'+e.poster;box.append(img);}return box;}
  function badge(e){const b=make('span',e.type,'kind');b.dataset.kind=e.type;return b;}
  function timing(e){
    const p=make('p');if(e.prefix)p.append(e.prefix+' ');
    e.ranges.forEach((range,i)=>{if(i)p.append(' · ');range.forEach((d,j)=>{if(j)p.append(' – ');const t=make('time',fmt(d,{day:'numeric',month:'short',year:'numeric'}));t.dateTime=d;p.append(t);});});
    if(!e.ranges.length)p.append(e.timing||'Date to be announced');if(e.hours)p.append(' · '+e.hours);return p;
  }
  const dialog=$('drawer');
  function register(e){
    const form=make('form'),out=make('output');out.setAttribute('aria-live','polite');form.append(make('h3','Event registration'));
    for(const [key,title] of [['name','Name'],['email','Email'],['roll_no','Roll number'],['website','Website']]){
      const label=make('label',title),input=make('input');input.name=key;input.type=key==='email'?'email':'text';input.required=key!=='website';label.hidden=key==='website';label.append(input);form.append(label);
    }
    const send=make('button','Register');form.append(send,out);
    form.onsubmit=async ev=>{ev.preventDefault();send.disabled=true;try{
      const r=await fetch('/api/events/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...Object.fromEntries(new FormData(form)),event_id:e.event_id})});
      if(!r.ok)throw Error((await r.json()).error||'Registration failed.');out.textContent='You are registered.';form.reset();
    }catch(err){out.textContent=err.message;send.disabled=false;}};
    return form;
  }
  function open(e,trigger){
    opener=trigger;const body=$('drawer-body'),h=make('h2',e.title);h.id='drawer-title';
    body.replaceChildren(art(e),badge(e),h,timing(e),clubMarkdown(e.text));
    for(const [k,v] of [['Venue',e.venue],['Winner',e.winner]])if(v)body.append(make('p',k+' · '+v));
    if(e.source)body.append(link('Championship details ↗',e.source));
    if(!past(e)){if(e.registration)body.append(register(e));else if(e.registerUrl)body.append(link('Register ↗',e.registerUrl));}
    const out=make('output');out.setAttribute('aria-live','polite');body.append(btn('Copy event link',async()=>{const u=new URL(location.href);u.hash='event-'+e.id;try{await navigator.clipboard.writeText(u.href);out.textContent='Link copied.';}catch{out.textContent=u.href;}}),out);
    dialog.showModal();$('close-drawer').focus();
  }
  $('close-drawer').onclick=()=>dialog.close();dialog.onclose=()=>opener?.focus();dialog.onclick=ev=>{if(ev.target===dialog&&ev.clientX<dialog.getBoundingClientRect().left)dialog.close();};
  function details(e){const b=btn(past(e)?'View recap':'Details',()=>open(e,b));return b;}
  function calendar(rows){
    const section=make('section',null,'calendar'),bar=make('div',null,'monthbar'),days=make('div',null,'days'),first=date(month+'-01');
    for(const delta of [-1,1]){
      const b=btn(delta===1?'›':'‹',()=>{first.setMonth(first.getMonth()+delta);month=stamp(first).slice(0,7);day='';render();document.querySelector('[data-shift="'+delta+'"]')?.focus();});b.dataset.shift=delta;b.setAttribute('aria-label',delta===1?'Next month':'Previous month');bar.append(b);if(delta===-1)bar.append(make('strong',first.toLocaleDateString('en-IN',{month:'long',year:'numeric'})));
    }
    for(const c of 'MTWTFSS')days.append(make('b',c));
    for(let i=0;i<(first.getDay()+6)%7;i++)days.append(make('span'));
    const total=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
    for(let n=1;n<=total;n++){
      const d=month+'-'+String(n).padStart(2,'0'),items=rows.filter(e=>e.ranges.some(([a,b=a])=>a<=d&&d<=b));
      if(!items.length){days.append(make('span',n));continue;}
      const b=btn(n,()=>{day=d;view='Calendar';render();document.querySelector('[data-day="'+d+'"]')?.focus();});b.dataset.day=d;b.setAttribute('aria-label',d+' · '+items.map(e=>e.title).join(', '));b.setAttribute('aria-pressed',String(day===d));
      const dots=make('span');for(const e of items){const dot=make('i');dot.dataset.kind=e.type;dots.append(dot);}b.append(dots);days.append(b);
    }
    section.append(bar,days);return section;
  }
  function render(){
    const rows=events.filter(e=>type==='All'||e.type===type);
    const shown=rows.filter(e=>view==='List'?past(e)===(period==='Past'):e.ranges.some(([a,b=a])=>a<=(day||month+'-31')&&b>=(day||month+'-01')));
    $('schedule-title').textContent=view==='Calendar'?'Event calendar':period==='Past'?'Past events archive':'Upcoming and undated events';
    $('month').replaceChildren(...(view==='Calendar'?[calendar(rows)]:[]));const aside=make('section',null,'side-next');aside.append(make('p','// championship','label'),make('h3','Varchas ’26'),link('Season schedule ↗','https://varchas-26.vercel.app/'));
    $('sidebar').replaceChildren(...(view==='List'?[calendar(rows)]:[]),aside);
    const results=$('results');results.replaceChildren();if(day)results.append(btn('Show whole month',()=>{day='';render();}));
    let group,year;
    for(const e of shown.sort((a,b)=>past(a)&&past(b)?end(b).localeCompare(end(a)):start(a).localeCompare(start(b)))){
      const card=make('article',null,'event-card');card.append(badge(e),make('h3',e.title),timing(e),make('p',e.winner?'Winner · '+e.winner:e.text),details(e));
      if(past(e)){const y=e.year||end(e).slice(0,4);if(y!==year){year=y;group=make('div',null,'archive');results.append(make('h3','// '+y,'year'),group);}card.prepend(art(e));group.append(card);}
      else{const stop=make('div',null,'stop');stop.append(make('span',start(e)?fmt(start(e),{day:'numeric',month:'short'}):'TBA','stamp'),card);results.append(stop);}
    }
    if(!shown.length)results.append(make('p','no events yet_','empty'));
    document.querySelectorAll('[data-choice]').forEach(b=>b.setAttribute('aria-pressed',String([type,view,view==='List'?period:''].includes(b.dataset.choice))));
  }
  for(const [id,choices] of [['types',['All',...new Set(events.map(e=>e.type))]],['period',['Upcoming','Past']],['views',['List','Calendar']]]){
    for(const c of choices){const b=btn(c,()=>{day='';if(id==='types')type=c;else if(id==='period'){period=c;view='List';}else view=c;render();});b.dataset.choice=c;$(id).append(b);}
  }
  const feature=next||recent;if(feature){const copy=make('div',null,'feature-copy'),actions=make('div',null,'feature-actions');copy.append(make('p',next?'// next event':'// from the archive','label'),badge(feature),make('h2',feature.title),timing(feature),make('p',feature.text));actions.append(details(feature));$('featured').replaceChildren(art(feature),copy,actions);}
  for(const [label,count] of [['Archived entries',events.filter(past).length],['Varchas disciplines',events.filter(e=>e.source&&e.id!=='kickoff').length],['Hackathons',events.filter(e=>e.type==='Hackathon').length],['Club programmes',events.filter(e=>!e.source).length]]){const cell=make('div');cell.append(make('strong',count),make('span',label));$('highlights').append(cell);}
  render();const linked=events.find(e=>location.hash==='#event-'+e.id);if(linked)open(linked,$('types').firstElementChild);
})().catch(()=>document.getElementById('featured').textContent='Could not load events. Refresh to retry.');
