// network first: notun update shathe shathe dekhabe, net na thakle purono copy
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
if(e.request.method!=='GET'||u.origin!==location.origin||/^\/(api|admin)/.test(u.pathname))return;
e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();caches.open('lw-1').then(x=>x.put(e.request,c))}return r}).catch(()=>caches.match(e.request).then(r=>r||Response.error())))});
