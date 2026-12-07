const el = id => document.getElementById(id);
const lang = el('language');
const source = el('source');
const drafts = new Map();
let examples;
let challenge;
let active;
function selectLanguage() {
  if (active) drafts.set(active, source.value);
  active = lang.value;
  source.value = drafts.get(active) ?? examples[active].source;
  el('filename').textContent = examples[active].filename;
  el('status').textContent = 'Output';
  el('output').textContent = 'Run your code to see the output here.';
}
async function execute(action) {
  for (const id of ['run', 'submit', 'language']) el(id).disabled = true;
  el('status').textContent = action === 'submit' ? 'Judging…' : 'Running…';
  el('output').textContent = '';
  try {
    const response = await fetch('/execute', {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:challenge.id, version:challenge.version,language:active, source:source.value, stdin:el('stdin').value, action})});
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'The compiler rejected the request.');
    document.querySelector('[value=result]').checked = true;
    el('status').textContent = result.status;
    el('output').textContent = result.output || '(no output)';
  } catch (error) {
    el('status').textContent = 'Connection error';
    el('output').textContent = error.message;
  } finally {
    for (const id of ['run', 'submit', 'language']) el(id).disabled = id === 'submit' && challenge.closed;
  }
}
async function init() {
  const endpoint = '/api/challenge' + location.search;
  const response = await fetch(endpoint);
  if (!response.ok) throw Error('No challenge available.');
  challenge = await response.json();
  document.querySelector('.toolbar a').href = location.href;
  renderChallenge();
  const filenames = {C:'main.c','C++':'main.cpp',Python:'main.py',Java:'Main.java'};
  examples = Object.fromEntries(Object.entries(challenge.starters).map(([language,source]) =>
    [language, {filename:filenames[language], source}]));
  el('stdin').value = challenge.samples[0]?.[0] || '';
  if (!challenge.preview && !challenge.closed) {
    const refresh = async () => {
      if (Date.now() < Date.parse(challenge.closes + ':00+05:30')) return;
      const res = await fetch('/api/challenge?id=' + challenge.id);
      if (!res.ok) return;
      const updated = await res.json();
      if (updated.closed) {
        challenge = updated;
        renderChallenge();
        el('submit').disabled = true;
        clearInterval(timer);
      }
    };
    const timer = setInterval(() => refresh().catch(console.error), 1000);
  }
  for(const option of lang.options) option.disabled=!challenge.languages.includes(option.value);
  if(!challenge.languages.length){el("status").textContent="No judge toolchain installed.";return;}
  if(lang.selectedOptions[0]?.disabled) lang.value=challenge.languages[0];
  selectLanguage();
  lang.onchange = selectLanguage;
  for (const action of ['run', 'submit']) {
    el(action).disabled = challenge.preview || (action === 'submit' && challenge.closed);
    el(action).onclick = () => execute(action);
  }
}
function renderChallenge() {
  const d = challenge;
  document.querySelector('h1').textContent = d.title;
  document.querySelector('.badge').textContent = d.difficulty;
  const pane = el('problem');
  pane.replaceChildren();
  const add = (tag, text, parent = pane) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const tags = add('div', '');
  tags.className = 'tags';
  d.topics.split(',').map(s => s.trim()).filter(Boolean).forEach(t => add('span',t,tags));
  if (d.preview) add('small','Admin preview');
  else add('small',(d.closed ? 'Closed ' : 'Closes ') + d.closes.replace('T',' ') + ' IST');
  add('div','').append(clubMarkdown(d.statement));
  for (const [title,key] of [['Input','input'],['Output','output'],['Constraints','constraints']]) {
    add('h3',title);
    add(key === 'constraints' ? 'code' : 'p',d[key]);
  }
  d.samples.forEach(([input,output],index) => {
    add('h3','Sample case ' + (index+1));
    const pair = add('div','');
    pair.className = 'sample';
    for (const [label,value] of [['INPUT',input],['OUTPUT',output]]) {
      const block = add('div','',pair);
      add('small',label,block);
      add('pre',value,block);
    }
  });
  add('p',d.explanation);
  if (d.closed) {
    add('h3','Editorial');
    add('div','').append(clubMarkdown(d.editorial));
    for (const [language,code] of Object.entries(d.solutions)) {
      if (code) add('pre',code,add('details','')).parentNode.prepend(addSummary(language));
    }
  }
}
function addSummary(text) {
  const summary = document.createElement('summary');
  summary.textContent = text;
  return summary;
}
init().catch(error => { el('problem').textContent = error.message; });
