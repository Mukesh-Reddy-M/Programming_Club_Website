const byId = id => document.getElementById(id);
const node = (tag,text='') => Object.assign(document.createElement(tag),{textContent:text});
let data, item, dirtyChallenge=false;
const form = byId('form');
function field(parent,label,value,update,type='textarea',key='') {
  const wrap=node('label',label);
  const input=node(type==='textarea'?'textarea':'input');
  if(type!=='textarea') input.type=type;
  input.dataset.field=key;input.value=value;
  input.oninput=()=>update(input.value);
  wrap.append(input);
  parent.append(wrap);
  if(["statement","editorial"].includes(key)) attachPreview(input);
}
function button(label,action) {
  const b=node('button',label);
  b.type='button';
  b.onclick=action;
  return b;
}
function edit(record) {
  dirtyChallenge=false;item=structuredClone(record);
  byId("unpublish").hidden=!record.published;
  byId("validation-results").replaceChildren();
  byId('message').textContent='';
  const fields=byId('fields');
  fields.replaceChildren();
  for(const [key,label,type] of [
    ['title','Problem title','text'],['difficulty','Difficulty','text'],['topics','Topics (comma separated)','text'],
    ['statement','Problem statement'],['input','Input format'],['output','Output format'],['constraints','Constraints'],
    ['explanation','Sample explanation'],['opens','Opens (IST)','datetime-local'],['closes','Closes (IST)','datetime-local'],
    ['editorial','Editorial · released after closing']
  ]) field(fields,label,item[key],v=>item[key]=v,type,key);
  renderCases();
  const code=byId('code');
  code.replaceChildren(node('h2','Language templates and solutions'));
  for(const language of Object.keys(item.starters)) {
    const details=node('details');
    details.append(node('summary',language));
    field(details,'Student starter code',item.starters[language],v=>item.starters[language]=v);
    field(details,'Reference solution · released after closing',item.solutions[language],v=>item.solutions[language]=v,"textarea","solutions."+language);
    code.append(details);
  }
  byId('save').disabled=!!item.published;
}
function renderCases() {
  const section=byId('cases');
  section.replaceChildren();
  for(const [key,label] of [['samples','Public samples'],['tests','Hidden test cases']]) {
    section.append(node('h2',label));
    item[key].forEach((row,index)=>{
      const group=node('fieldset');
      group.append(node('legend','Case '+(index+1)));
      field(group,'Input',row[0],v=>row[0]=v,"textarea",key+"["+index+"].input");
      field(group,'Expected output',row[1],v=>row[1]=v,"textarea",key+"["+index+"].output");
      group.append(button('Remove',()=>{dirtyChallenge=true;item[key].splice(index,1);renderCases();}));
      section.append(group);
    });
    section.append(button('Add case',()=>{dirtyChallenge=true;item[key].push(['','']);renderCases();}));
  }
}
async function load(id) {
  const response=await adminFetch('/api/admin');
  if(!response.ok) throw Error('Could not load challenges.');
  data=await response.json();
  edit(data.records.find(r=>r.id===id) || data.blank);
  drawChallenges();
}
function statusOf(record){
  const now=new Date(Date.now()+19800000).toISOString().slice(0,16);
  return !record.published?'Draft':now<record.opens?'Scheduled':now>=record.closes?'Closed':'Live';
}
function drawChallenges(){
  const list=byId('records');list.replaceChildren();
  for(const record of data?.records||[]){
    const status=statusOf(record);
    if(!record.title.toLowerCase().includes(byId('challenge-search').value.toLowerCase()) ||
       !['All',status].includes(byId('challenge-filter').value) || !['All',record.difficulty].includes(byId('difficulty-filter').value)) continue;
    const entry=button(record.title,()=>{if(!dirtyChallenge||confirm('Discard unsaved changes?')){edit(record);drawChallenges();}});
    entry.append(node('small',status));entry.setAttribute('aria-pressed',String(item.id===record.id));list.append(entry);
  }
}
for(const [id,choices] of [['challenge-filter',['All','Draft','Scheduled','Live','Closed']],['difficulty-filter',['All','Beginner','Easy','Medium','Hard']]]){
  byId(id).replaceChildren(...choices.map(c=>new Option(c,c)));byId(id).onchange=drawChallenges;
}
byId('challenge-search').oninput=drawChallenges;
form.addEventListener('input',()=>dirtyChallenge=true);
window.addEventListener('beforeunload',e=>{if(dirtyChallenge){e.preventDefault();e.returnValue='';}});
async function save(mode) {
  const preview=mode==='preview';
  if(preview && item.published) {
    window.open('/?preview='+item.id,'_blank','noopener');
    byId('message').textContent='Previewing the saved version. Publish edits to update it.';
    return;
  }
  try {
    form.inert=true;
    const res=await adminFetch('/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...item,published:['publish','override'].includes(mode),override:mode==='override'})});
    const result=await res.json();
    if(!res.ok){markField(result.field);throw Error(result.error || 'Save failed.');}
    await load(result.id);
    if(preview) location.href='/?preview='+result.id;
    else byId('message').textContent=['publish','override'].includes(mode)?'Schedule published.':'Draft saved.';
  } catch(e) {byId('message').textContent=e.message;}
  finally {form.inert=false;}
}
form.onsubmit=e=>e.preventDefault();
byId('new').onclick=()=>{if(data&&(!dirtyChallenge||confirm('Discard unsaved changes?'))){edit(data.blank);drawChallenges();}};
for(const mode of ['save','publish','preview','override']) byId(mode).onclick=()=>save(mode);
load().catch(e=>byId('message').textContent=e.message);

function markField(key){
  form.querySelectorAll('[aria-invalid]').forEach(el=>el.removeAttribute('aria-invalid'));
  const target=[...form.querySelectorAll('[data-field]')].find(el=>el.dataset.field===key||el.dataset.field.startsWith(key+'[')||el.dataset.field.startsWith(key+'.'));
  if(target){if(target.closest('details'))target.closest('details').open=true;target.setAttribute('aria-invalid','true');target.focus();target.scrollIntoView({block:'center'});}
}
byId('validate').onclick=async()=>{
  form.inert=true;byId('message').textContent='Running solutions…';
  try{
    const res=await adminFetch('/api/admin/validate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(item)});
    const report=await res.json();if(!res.ok){markField(report.field);throw Error(report.error);}
    const table=node('table');const header=table.insertRow();for(const title of ['Language','Case','Verdict','Runtime','Expected / actual'])header.append(node('th',title));
    for(const [language,cases] of Object.entries(report.results))cases.forEach((c,i)=>{
      const row=table.insertRow();for(const value of [language,i+1,c.status,c.ms+' ms',c.status==='Pass'?'—':c.expected+' / '+c.actual])row.insertCell().textContent=value;
    });
    byId('validation-results').replaceChildren(table,node('p','Duplicate cases: '+(report.duplicates.join(', ')||'none')+' · No matching output: '+(report.unmatched.join(', ')||'none')));
    byId('message').textContent=report.passed?'Reference solution passed.':'Validation failed.';
  }catch(error){byId('message').textContent=error.message;}finally{form.inert=false;}
};
byId('unpublish').onclick=async()=>{
  try{
    const rows=await (await adminFetch('/api/admin/submissions')).json();
    if(await askAdmin('Unpublish '+item.title+'? This challenge has '+rows.filter(r=>r.challenge_id===item.id).length+' submissions.')) await save('save');
  }catch(error){byId('message').textContent=error.message;}
};
