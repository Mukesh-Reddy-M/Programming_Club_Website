/* UI for persisted events and announcements. No dependencies on admin.js globals. */
(() => {
  const el = id => document.getElementById(id);
  const make = (tag, text) => Object.assign(document.createElement(tag), {textContent: text || ''});
  let kind = 'events', current = {}, dirty = false, busy = false;
  const form = el('content-form');
  const specs = {
    events: [['title','Event title','text'], ['type','Event type','select'], ['start','Start date (IST)','date'], ['end','End date (optional, inclusive)','date'], ['hours','Time, e.g. 2:00–4:00 PM IST','text'], ['venue','Venue / online meeting location','text'], ['text','Event description','textarea'], ['link','Registration URL (optional)','url']],
    team: [['title','Member name','text'],['role','Role','text'],['group','Committee group','select'],['domains','Domain','text'],['LinkedIn','LinkedIn URL','url'],['GitHub','GitHub URL','url'],['Instagram','Instagram URL','url']],
    announcements: [['title','Announcement title','text'], ['text','Announcement message','textarea'], ['link','More information URL (optional)','url']]
  };
  let saved=[];
  const confirmLeave = () => !dirty || confirm('Discard your unsaved changes?');
  function edit(record = {}) {
    current = {...record};
    if(kind==="team") current.socials={...record.socials}; dirty = false;
    el('content-editor-title').textContent = record.id ? 'Edit ' + (kind === 'events' ? 'event' : 'announcement') : 'New draft';
    el('content-state').textContent = record.published ? 'Published · visible on the website' : 'Draft · not visible on the website';
    el('content-message').textContent = '';
    el('content-unpublish').hidden = !record.published;
    el('content-save').hidden = !!record.published;
    el('content-publish').textContent = record.published ? 'Update published content' : 'Publish';
    el('content-fields').replaceChildren();
    for (const [key, title, type] of specs[kind]) {
      const label = make('label', title), input = make(type === 'textarea' ? 'textarea' : type === 'select' ? 'select' : 'input');
      input.id = 'content-' + key;
      if (type === 'select') for (const name of (key==='group'?['core','leads']:['Workshop','Hackathon','Contest','Talk','Social','Festival','Challenge','Championship'])) input.append(new Option(name, name));
      else if (type !== 'textarea') input.type = type;
      input.value = record[key] || record.socials?.[key] || (key==='group'?'core':key === 'type' ? 'Workshop' : '');
      if (type !== 'select') input.maxLength = key === 'text' ? 12000 : 500;
      current[key] = input.value;
      input.required = key === 'title';
      input.addEventListener('input', () => {if(['GitHub','LinkedIn','Instagram'].includes(key)){if(input.value)current.socials[key]=input.value;else delete current.socials[key];}else current[key] = input.value; dirty = true;});
      label.append(input); el('content-fields').append(label);if(key==='text')attachPreview(input);
    }
    if(kind==='events'){
      for(const [key,text,type] of [['registration','Enable club registration','checkbox'],['capacity','Capacity (0 means unlimited)','number'],['deadline','Registration deadline (IST)','datetime-local']]){
        const label=make('label',text),input=make('input');input.type=type;
        if(type==='checkbox')input.checked=!!record[key];else input.value=record[key]??(type==='number'?0:'');
        input.oninput=()=>{current[key]=type==='checkbox'?input.checked:type==='number'?Number(input.value):input.value;dirty=true;};
        label.append(input);el('content-fields').append(label);
      }
    }
    if(kind==='events'||kind==='team'){
      const key=kind==='team'?'photo':'poster',label=make('label','Upload image (PNG, JPEG or WebP, up to 3 MB)'),input=make('input'),img=make('img'),remove=make('button','Remove image');
      input.type='file';input.accept='image/png,image/jpeg,image/webp';remove.type='button';
      function show(){img.hidden=remove.hidden=!current[key];if(current[key])img.src=current[key].startsWith('/')?current[key]:'/assets/events/'+current[key];}
      img.alt='Image preview';img.width=160;show();
      remove.onclick=()=>{current[key]='';input.value='';dirty=true;show();};
      input.onchange=async()=>{
        const file=input.files[0];if(!file)return;
        busy=true;form.inert=true;
        try{
          if(file.size>3*1024*1024)throw Error('Choose an image up to 3 MB.');
          const image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
          const res=await adminFetch('/api/admin/upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image})});
          const out=await res.json();if(!res.ok)throw Error(out.error);current[key]=out.url;dirty=true;show();
        }catch(err){el('content-message').textContent=err.message;}finally{busy=false;form.inert=false;}
      };
      label.append(input);el('content-fields').append(label,img,remove);
    }
  }
  async function refresh(id) {
    const response = await adminFetch('/api/admin/content?kind=' + kind);
    if (!response.ok) throw Error('Could not load content. Check that the local server is running.');
    const records = await response.json();
    saved=records;edit(records.find(record => record.id === id));drawRecords();
  }
  function drawRecords(){
    const records=saved.filter(r=>r.title.toLowerCase().includes(el('content-search').value.toLowerCase())&&['All',r.published?'Published':'Draft'].includes(el('content-filter').value)&&(kind!=='events'||['All',r.type].includes(el('type-filter').value)));
    el('content-records').replaceChildren();
    if (!records.length) el('content-records').append(make('p','No saved entries yet. Create your first draft.'));
    for (const record of records) {
      const button = make('button', record.title + (record.published ? ' · Published' : ' · Draft'));
      button.type = 'button';
      button.setAttribute('aria-pressed',String(current.id===record.id));button.onclick=()=>{if(!busy&&confirmLeave()){edit(record);drawRecords();}};
      el('content-records').append(button);
    }
  }
  async function save(published) {
    if (busy || !form.reportValidity()) return;
    busy = true; form.inert = true;
    try {
      const response = await adminFetch('/api/admin/content', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...current, kind, published})});
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Could not save.');
      dirty = false;
      await refresh(result.id);
      el('content-message').textContent = published && kind==='events' && current.start<new Date(Date.now()+19800000).toISOString().slice(0,10) ? 'Published with a past start date. Check the archive.' : published ? 'Published. Refresh the public page to see your changes.' : 'Draft saved. It is hidden from the public website.';
    } catch (error) {el('content-message').textContent = error.message;}
    finally {busy = false; form.inert = false;}
  }
  document.querySelectorAll('[data-section]').forEach(button => button.onclick = async () => {
    if (busy || !confirmLeave()) return;
    const section = button.dataset.section;el('module-panel').hidden=true;
    document.querySelectorAll('[data-section]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    el('challenge-panel').hidden = section !== 'challenges';
    el('content-panel').hidden = section === 'challenges';
    dirty = false;
    if (section === 'challenges') return;
    kind = section;el('type-filter-label').hidden=kind!=='events'; busy = true; form.inert = true;
    el('content-heading').textContent = kind==='team'?'Team':kind === 'events' ? 'Events' : 'Announcements';
    el('content-help').textContent = kind==='team'?'Manage the public team roster.':kind === 'events' ? 'New events appear in the public event list and calendar. Existing historical events remain in the archive.' : 'Published messages appear on the home page, newest first. Unpublish notices when they are no longer relevant.';
    edit(); el('content-records').replaceChildren();
    try {await refresh();} catch (error) {el('content-message').textContent = error.message;}
    finally {busy = false; form.inert = false;}
  });
  el('type-filter').replaceChildren(...['All','Workshop','Contest','Talk','Social','Festival','Hackathon','Championship','Challenge'].map(x=>new Option(x,x)));
  for(const id of ['content-search','content-filter','type-filter'])el(id).oninput=drawRecords;
  window.canLeaveContent=()=>!busy&&confirmLeave();
  el('content-new').onclick = () => {if (!busy && confirmLeave()) edit();};
  el('content-save').onclick = () => save(false);
  el('content-unpublish').onclick = () => save(false);
  form.onsubmit = event => {event.preventDefault();save(true);};
  window.addEventListener('beforeunload', event => {if (dirty) {event.preventDefault();event.returnValue = '';}});
})();
