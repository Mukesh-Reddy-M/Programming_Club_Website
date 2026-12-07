const login = document.querySelector('#login'), status = login.querySelector('output');
if(location.search === '?expired') status.textContent='Session expired. Sign in again.';
login.onsubmit=async event=>{
  event.preventDefault();
  try {
    const res=await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(login)))});
    if(res.ok) location.replace('/admin');
    else status.textContent=res.status===429?'Too many attempts. Try again in 15 minutes.':'Sign-in failed.';
  } catch {status.textContent='Could not reach the server.';}
};
