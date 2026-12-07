const sessionReady = fetch('/api/admin/session').then(async response=>{
  if(response.status===401) location.replace('/admin/login?expired');
  if(!response.ok) throw Error('Please sign in again.');
  return response.json();
});
async function adminFetch(url, options={}) {
  const {csrf} = await sessionReady;
  const response = await fetch(url,{...options,headers:{...options.headers,'X-CSRF-Token':csrf}});
  if(response.status===401) location.replace('/admin/login?expired');
  return response;
}
document.querySelector('#logout').onclick=async()=>{
  if((await adminFetch('/api/admin/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).ok) location.replace('/admin/login');
};
sessionReady.then(data=>{document.querySelector('#judge-info').textContent=data.warning+' '+Object.entries(data.languages).map(([name,version])=>name+' · '+(version||'missing')).join(' | ');});
const theme=document.querySelector('.theme input');
theme.checked=localStorage.getItem('club-admin-theme')==='light';
theme.onchange=()=>localStorage.setItem('club-admin-theme',theme.checked?'light':'dark');
