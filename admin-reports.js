// Read-only reports and explicit lifecycle actions share the authenticated API.
function askAdmin(message, typed) {
  return new Promise(resolve=>{
    const dialog=node('dialog'),title=node('h2',message),form=node('form');
    dialog.setAttribute('aria-label',message);
    form.method='dialog';form.append(title);
    let input;
    if(typed!==undefined){const label=node('label','Type the title exactly');input=node('input');label.append(input);form.append(label);}
    const ok=node('button','Confirm');ok.value='yes';ok.disabled=!!typed;
    if(input) input.oninput=()=>ok.disabled=input.value!==typed;
    form.append(button('Cancel',()=>dialog.close()),ok);dialog.append(form);document.body.append(dialog);
    dialog.onclose=()=>{resolve(dialog.returnValue==='yes');dialog.remove();};dialog.showModal();
  });
}
(() => {
  const body=byId('module-body');
  const get=async path=>{const r=await adminFetch('/api/admin/'+path);if(!r.ok)throw Error('Could not load report.');return r.json();};
  const action=async(path,payload)=>{const r=await adminFetch('/api/admin/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const out=await r.json();if(!r.ok)throw Error(out.error);return out;};
  const date=ts=>new Date(ts*1000).toLocaleString();
  const state=r=>r.state||(r.kind==='challenges'?statusOf(r):r.published?'Published':'Draft');
  function link(text,url){const a=node('a',text);a.href=url;return a;}
  function field(label,values,parent){const wrap=node('label',label),input=node(values?'select':'input');if(values)values.forEach(v=>input.add(new Option(v,v)));else input.type='search';wrap.append(input);parent.append(wrap);return input;}
  function cell(row,value){const c=row.insertCell();if(value instanceof Node)c.append(value);else c.textContent=value;}
  function grid(parent,labels,rows){const table=node('table'),head=table.insertRow();labels.forEach(k=>head.append(node('th',k)));for(const values of rows){const row=table.insertRow();values.forEach(v=>cell(row,v));}const wrap=node('div');wrap.className='report-table';wrap.append(table);parent.append(wrap);}
  function queue(records,parent){
    const now=new Date(Date.now()+19800000).toISOString().slice(0,16), scheduled=records.filter(r=>r.kind==='challenges'&&r.published&&!r.state&&r.closes>now).sort((a,b)=>a.opens.localeCompare(b.opens));
    parent.append(node('h3','Schedule queue · IST'));
    let end=now;
    for(const r of scheduled){
      if(end!==now&&r.opens<end) parent.append(node('p','Overlapping challenge schedule.'));
      if(Date.parse(r.opens)-Date.parse(end)>7*86400000)parent.append(node('p','A week has no scheduled challenge.'));
      parent.append(node('p',r.opens.replace('T',' ')+' → '+r.closes.replace('T',' ')+' · '+r.title));end=end>r.closes?end:r.closes;
    }
    const monday=new Date(now.slice(0,10)+'T00:00:00Z');monday.setUTCDate(monday.getUTCDate()+7-(monday.getUTCDay()+6)%7);
    const next=monday.toISOString().slice(0,16),following=new Date(+monday+7*86400000).toISOString().slice(0,16);
    if(!scheduled.some(r=>r.opens<following&&r.closes>next))parent.append(node('p','No challenge scheduled next week.'));
  }
  async function records(){
    const rows=await get('inventory'),search=field('Find a record',null,body),filter=field('Status',['All','Draft','Live','Scheduled','Closed','Published','trash','archive'],body),result=node('div');body.append(result);
    const draw=()=>{result.replaceChildren();grid(result,['Record','Section','Status','Actions'],rows.filter(r=>(filter.value==='All'||state(r)===filter.value)&&r.title.toLowerCase().includes(search.value.toLowerCase())).map(r=>{
      const actions=node('div');
      for(const op of r.state==='trash'?['restore','purge']:r.state==='archive'?['restore','trash']:(r.kind==='team'?['up','down','duplicate','archive','trash']:['duplicate','archive','trash'])){
        actions.append(button(op==='purge'?'Delete forever':op,async()=>{try{
          if(op==='purge'&&!await askAdmin('Delete '+r.title+' forever?',r.title))return;
          await action('manage',{kind:r.kind,id:r.id,version:r.version,action:op,confirmation:op==='purge'?r.title:undefined});await open('records');
        }catch(err){result.prepend(node('p',err.message));}}));
      }
      return [r.title,r.kind,state(r),actions];
    }));queue(rows,result);};search.oninput=filter.onchange=draw;draw();
  }
  function codeViewer(code){const d=node('dialog');d.setAttribute('aria-label','Submitted code');d.append(node('pre',code),button('Close',()=>d.close()));document.body.append(d);d.onclose=()=>d.remove();d.showModal();}
  async function reports(name){
    const rows=await get(name);body.append(link('Export CSV','/api/admin/'+name+'?csv'));
    const keys=name==='submissions'?['challenge_id','language','verdict']:name==='activity'?['action','record_type']:['event_id'];
    const filters=keys.map(k=>field(k,['All',...new Set(rows.map(r=>String(r[k])))],body)), sort=field('Sort by',name==='submissions'?['Newest','Oldest','Runtime','Language','Verdict']:['Newest','Oldest'],body),result=node('div');body.append(result);
    const draw=()=>{const visible=rows.filter(r=>filters.every((f,i)=>f.value==='All'||String(r[keys[i]])===f.value));
      if(sort.value==='Oldest')visible.reverse();else if(sort.value==='Runtime')visible.sort((a,b)=>b.runtime_ms-a.runtime_ms);else if(['Language','Verdict'].includes(sort.value))visible.sort((a,b)=>a[sort.value.toLowerCase()].localeCompare(b[sort.value.toLowerCase()]));
      result.replaceChildren(node('p',visible.length+' entries'));
      if(name==='submissions'){
        const accepted=visible.filter(r=>r.verdict==='Accepted').length;
        result.append(node('p',new Set(visible.map(r=>r.client_id)).size+' participants · '+Math.round(100*accepted/(visible.length||1))+'% accepted'));
        for(const k of ['verdict','language'])for(const v of new Set(visible.map(r=>r[k]))){const count=visible.filter(r=>r[k]===v).length,meter=node('meter');meter.max=visible.length;meter.value=count;const label=node('label',v+' · '+count+' ');label.append(meter);result.append(label);}
        grid(result,['Challenge','Language','Verdict','Cases','Runtime','Code'],visible.map(r=>[r.challenge_id,r.language,r.verdict+(r.similar?' · possible plagiarism':''),r.passed+'/'+r.total,r.runtime_ms+' ms',button('View code',()=>codeViewer(r.code))]));
      }else if(name==='activity')grid(result,['Time','Actor','Action','Record'],visible.map(r=>[date(r.at),r.actor,r.action,[r.record_type,r.record_id].filter(Boolean).join(' ')]));
      else grid(result,['Event','Name','Email','Roll number','Registered'],visible.map(r=>[r.event_id,r.name,r.email,r.roll_no,date(r.created_at)]));
    };[...filters,sort].forEach(f=>f.onchange=draw);draw();
  }
  async function dashboard(){
    const [rows,submissions,registrations,activity,session,attention]=await Promise.all([get('inventory'),get('submissions'),get('registrations'),get('activity'),sessionReady,get('attention')]);
    const live=rows.filter(r=>state(r)==='Live'),future=rows.filter(r=>state(r)==='Scheduled').sort((a,b)=>a.opens.localeCompare(b.opens));
    const cards=node('div');cards.className='dashboard-cards';
    const today=new Date(Date.now()+19800000).toISOString().slice(0,10);
    for(const [title,value] of [['Live challenge',live.map(r=>r.title+' · closes in '+Math.ceil((Date.parse(r.closes+':00+05:30')-Date.now())/3600000)+' h').join(', ')||'None'],['Next scheduled challenge',future[0]?.title||'None'],['Submissions in 7 days',submissions.filter(r=>r.created_at>Date.now()/1000-604800).length],['Upcoming events',rows.filter(r=>r.kind==='events'&&r.published&&(r.end||r.start)>=today).length+' · '+registrations.length+' registrations'],['Judge status',session.warning]]){
      const card=node('article');card.append(node('h3',title),node('p',String(value)));cards.append(card);
    }
    body.append(cards,link('Download database backup','/api/admin/backup'));body.append(node('h3','Needs attention'),node('p',attention.failures+' failed validation results'));for(const r of rows.filter(r=>state(r)==='Draft'&&attention.older.some(([kind,id])=>r.kind===kind&&r.id===id)))body.append(node('p','Older draft · '+r.title));queue(rows,body);body.append(node('h3','Recent activity'));activity.slice(0,5).forEach(r=>body.append(node('p',date(r.at)+' · '+r.action+' '+r.record_type)));
  }
  let generation=0;
  async function open(name){
    if(!byId('content-panel').hidden&&!window.canLeaveContent())return;
    const id=++generation;
    byId('challenge-panel').hidden=byId('content-panel').hidden=true;byId('module-panel').hidden=false;
    document.querySelectorAll('.admin-sections button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.module===name)));
    body.replaceChildren(node('h2',name==='dashboard'?'Overview':name==='records'?'Records & schedule':name[0].toUpperCase()+name.slice(1)));
    try{if(name==='dashboard')await dashboard();else if(name==='records')await records();else await reports(name);}catch(err){if(id===generation)body.append(node('p',err.message));}
  }
  document.querySelectorAll('[data-module]').forEach(b=>b.onclick=()=>open(b.dataset.module));
  document.querySelectorAll('[data-section]').forEach(b=>b.addEventListener('click',()=>document.querySelectorAll('[data-module]').forEach(m=>m.setAttribute('aria-pressed','false'))));
  open('dashboard');
})();
