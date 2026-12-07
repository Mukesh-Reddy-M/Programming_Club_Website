(async()=>{
const response=await fetch('/api/team');
if(!response.ok) throw Error('Could not load team.');
const members=await response.json();

const groups = {core:"Core committee", leads:"Domain leads and deputies"};
const node = (tag, cls, text) => Object.assign(document.createElement(tag), {className:cls, textContent:text || ''});
const networks = {
  LinkedIn:'M3 9h4v12H3z M5 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M10 9h4v2q2-4 6-2 2 1 2 5v7h-4v-7q0-3-2-3t-2 3v7h-4z',
  GitHub:'M8 4 5 2 4 7q-3 3-1 8 1 3 6 4v3h6v-3q5-1 6-4 2-5-1-8l-1-5-3 2q-4-1-8 0',
  Instagram:'M6 2h12q4 0 4 4v12q0 4-4 4H6q-4 0-4-4V6q0-4 4-4zm0 2q-2 0-2 2v12q0 2 2 2h12q2 0 2-2V6q0-2-2-2z M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10m0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6 M17 5h2v2h-2z'
};
function avatar(m) {
  const box = node('div','avatar',m.name.replace(/^Dr\. /,'').split(' ').map(w=>w[0]).join(''));
  box.setAttribute('role','img');
  box.setAttribute('aria-label',m.name+', '+(m.role || 'Volunteer'));
  if (m.photo) {
    const img = new Image(); img.alt = box.getAttribute('aria-label'); img.loading='lazy';
    img.onerror=()=>img.remove(); img.src=m.photo; box.append(img);
  }
  return box;
}
function profile(m) {
  const card=node('article','member'); card.dataset.domain=m.domains; card.tabIndex=0;
  const info=node('div','info'); card.append(avatar(m),info); info.append(node('h3','',m.name));
  if (m.role) info.append(node('span','role',m.role));
  if (m.role==='Club Captain') card.classList.add('president');
  if (!m.socials) return card;
  const links=node('div','socials');
  for(const [network,path] of Object.entries(networks)){
    const link=node('a',''), url=m.socials?.[network];
    if (!url) continue;
    link.href=url;
    link.setAttribute('aria-label',network==='GitHub' ? 'Programming Club on GitHub' : m.name+' on '+network);
    link.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="'+path+'"/></svg>';
    links.append(link);
  }
  info.append(links);return card;
}
const sections=[];
for(const [key,title] of Object.entries(groups)){
  const section=node('section','group');section.dataset.group=key;
  const grid=node('div','members');
  for(const m of members.filter(m=>m.group===key || m.additionalGroup===key)) grid.append(profile(m));
  section.append(node('p','label','// '+key),node('h2','',title),grid);
  document.querySelector('#roster').append(section);sections.push(section);
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function reveal(card,delay=0,duration=150){
  if(!reduced.matches && card.animate) card.animate([{opacity:0,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration,delay,fill:'backwards'});
}
for(const domain of ['All','Core','Tech','Events','Design','Content']){
  const chip=node('button','',domain);chip.type='button';chip.setAttribute('aria-pressed',String(domain==='All'));
  chip.addEventListener('click',()=>{
    for(const choice of chip.parentNode.children) choice.setAttribute('aria-pressed',String(choice===chip));
    for(const section of sections){
      const cards=[...section.querySelectorAll('.member')];
      for(const card of cards) card.hidden=domain!=='All' && !card.dataset.domain.split(' ').includes(domain);
      section.hidden=cards.every(card=>card.hidden);
      for(const card of cards.filter(card=>!card.hidden)) reveal(card);
    }
  });
  document.querySelector('#filters').append(chip);
}
if('IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>{
    entries.filter(e=>e.isIntersecting).forEach((e,i)=>{reveal(e.target,(i%4)*35,300);observer.unobserve(e.target)});
  });
  document.querySelectorAll('.member').forEach(card=>observer.observe(card));
}
// Direct-file previews use the club's local server for the shared navigation.
if(location.protocol==='file:') document.querySelectorAll('header a').forEach(a=>{a.href='http://127.0.0.1:8771'+a.getAttribute('href')});

})().catch(()=>document.querySelector('#roster').textContent='Could not load the roster. Refresh to retry.');
