/* gallery.js — ConjoApp: galería + carrusel + carrito + checkout + theme + anti-capturas */
const $ = (s) => document.querySelector(s);
let cart = JSON.parse(localStorage.getItem('conjoapp_cart') || '[]');
let currentEvent = null, allPhotos = [], currentLb = null, currentLbIdx = 0;

// ─── Theme ─────────────────────────────────────────────────
function getTheme(){return localStorage.getItem('conjoapp_theme')||'dark'}
function setTheme(t){document.documentElement.setAttribute('data-theme',t);localStorage.setItem('conjoapp_theme',t);const b=$('#themeBtn');if(b)b.innerHTML=t==='dark'?'<i class="fas fa-sun"></i>':'<i class="fas fa-moon"></i>'}
setTheme(getTheme());

// ─── Anti-capturas reforzada ───────────────────────────────
document.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('dragstart',e=>{if(e.target.tagName==='IMG')e.preventDefault()});
document.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();
  const blockKeys = e.key==='PrintScreen'||(e.ctrlKey&&(k==='p'||k==='s'||k==='c'||k==='x'||k==='u'))||(e.ctrlKey&&e.shiftKey&&(k==='s'||k==='i'||k==='j'));
  if(blockKeys){
    e.preventDefault();
    const b=$('#screenshotBlocker');
    if(b){b.classList.add('active');setTimeout(()=>b.classList.remove('active'),2000)}
    return false;
  }
});
// Detectar cambio de visibilidad (intento de screenshot en móvil)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    const lb=$('#lightbox');
    if(lb&&lb.classList.contains('active')){lb.style.opacity='0.05'}
    const grid=$('#galleryGrid');
    if(grid)grid.style.filter='blur(20px)';
  }else{
    const lb=$('#lightbox');if(lb)lb.style.opacity='';
    const grid=$('#galleryGrid');if(grid)grid.style.filter='';
  }
});
// Bloquear touch-and-hold en imágenes (mobile screenshot menu)
document.addEventListener('touchstart',e=>{
  if(e.target.tagName==='IMG'){e.target.style.pointerEvents='none';setTimeout(()=>{e.target.style.pointerEvents=''},0)}
},{passive:true});

// ─── Back button: confirmación antes de salir ──────────────
history.pushState({app:1},'',location.href);
window.addEventListener('popstate',e=>{
  // Si hay lightbox o carrito abierto, cerrarlo en vez de salir
  const lb=$('#lightbox');const cart=$('#cartPanel');const co=$('#checkoutModal');
  if(co&&co.classList.contains('active')){co.classList.remove('active');history.pushState({app:1},'',location.href);return}
  if(lb&&lb.classList.contains('active')){closeLightbox();history.pushState({app:1},'',location.href);return}
  if(cart&&cart.classList.contains('active')){cart.classList.remove('active');history.pushState({app:1},'',location.href);return}
  // Mostrar confirmación de salida
  showExitConfirm();
});
function showExitConfirm(){
  const modal=document.createElement('div');
  modal.id='exitModal';
  modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
  modal.innerHTML=`<div style="background:var(--bg-card);border:1px solid var(--green);border-radius:16px;padding:28px 24px;max-width:340px;width:100%;text-align:center;">
    <i class="fas fa-circle-question" style="font-size:2.4rem;color:var(--green);margin-bottom:14px;"></i>
    <h3 style="color:var(--text);font-size:1.1rem;margin-bottom:8px;">¿Realmente deseas salir?</h3>
    <p style="color:var(--text-muted);font-size:0.86rem;margin-bottom:20px;">Perderás tu carrito si no has completado la compra.</p>
    <div style="display:flex;gap:10px;">
      <button id="exitNo" style="flex:1;background:var(--green);color:#fff;border:none;padding:12px;border-radius:10px;font-weight:700;cursor:pointer;"><i class="fas fa-xmark"></i> No, quedarme</button>
      <button id="exitYes" style="flex:1;background:transparent;border:1px solid var(--red);color:var(--red);padding:12px;border-radius:10px;font-weight:700;cursor:pointer;"><i class="fas fa-door-open"></i> Sí, salir</button>
    </div></div>`;
  document.body.appendChild(modal);
  document.getElementById('exitNo').onclick=()=>{modal.remove();history.pushState({app:1},'',location.href)};
  document.getElementById('exitYes').onclick=()=>{modal.remove();try{window.location.href='/'}catch(e){window.location='/'}};
}

// ─── Init ──────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded',()=>{
  const tb=$('#themeBtn');if(tb)tb.addEventListener('click',()=>setTheme(getTheme()==='dark'?'light':'dark'));
  const parts=window.location.pathname.split('/').filter(Boolean);
  const slug=parts.length>=2?parts[1]:parts[0];
  if(slug&&slug!=='event')loadEvent(slug);else if(parts[0])loadEvent(parts[0]);
  updateCartUI();
  const fab=$('#cartFab');if(fab)fab.addEventListener('click',toggleCart);
  const cn=$('#checkoutName');if(cn)cn.addEventListener('input',checkSend);
  const cp=$('#checkoutPhone');if(cp)cp.addEventListener('input',checkSend);
  const lb=$('#lightbox');
  if(lb)lb.addEventListener('click',e=>{if(e.target===e.currentTarget||e.target.classList.contains('lightbox-stage')||e.target.classList.contains('lightbox-watermark'))closeLightbox()});
  const co=$('#checkoutModal');
  if(co)co.addEventListener('click',e=>{if(e.target===e.currentTarget)e.currentTarget.classList.remove('active')});
  // Swipe en lightbox
  if(lb)attachSwipe(lb);
});

async function loadEvent(slug){
  try{
    const r=await fetch(`/api/events?slug=${encodeURIComponent(slug)}`);
    const d=await r.json();
    const ev=(d.events||[]).find(e=>e.slug===slug)||d.events?.[0];
    if(!ev){$('#eventPage').innerHTML='<div class="empty"><i class="fas fa-calendar-xmark"></i><p>Evento no encontrado</p></div>';return}
    currentEvent=ev;document.title=`${ev.title} | ConjoApp`;
    const pr=await fetch(`/api/photos?event_id=${ev.id}`);
    const pd=await pr.json();allPhotos=pd.photos||[];
    renderEvent(ev,allPhotos);
  }catch(e){$('#eventPage').innerHTML=`<div class="empty"><i class="fas fa-exclamation-triangle"></i><p>${e.message}</p></div>`}
}

function watermarksTile(){
  // Marca de agua densa: 6 tiles "© ConjoApp" distribuidos
  let html='<div class="watermark-grid">';
  const positions=[['8%','12%'],['52%','8%'],['78%','40%'],['18%','48%'],['42%','72%'],['68%','78%'],['28%','22%'],['88%','62%']];
  positions.forEach(p=>{html+=`<span class="wm-tile" style="top:${p[0]};left:${p[1]};">© ConjoApp</span>`});
  html+='</div>';
  return html;
}

function renderEvent(ev,photos){
  $('#eventPage').innerHTML=`
    <section class="hero" style="padding:24px 20px;">
      <h1 style="font-size:1.3rem;">${ev.title}</h1>
      <p style="color:var(--text-muted);font-size:0.86rem;margin-top:6px;">${ev.date||''} ${ev.location?'· '+ev.location:''} · $${ev.price_per_photo} USD/foto</p>
      ${ev.discount_threshold?`<p style="color:var(--gold);font-size:0.82rem;margin-top:6px;"><i class="fas fa-tag"></i> ${ev.discount_threshold}+ fotos = ${ev.discount_percent}% off</p>`:''}
    </section>
    <div class="search-bar"><input type="text" class="search-input" id="searchInput" placeholder="Buscar por dorsal..." oninput="filterPhotos()"><button class="search-btn" onclick="filterPhotos()"><i class="fas fa-search"></i></button></div>
    <div class="gallery-grid" id="galleryGrid">${photos.length?photos.map((p,i)=>`<div class="gallery-item ${isInCart(p.id)?'added':''}" onclick="openLightbox(${p.id})" data-dorsal="${p.dorsal||''}" data-idx="${i}"><img src="/api/photos/serve?key=${encodeURIComponent(p.thumbnail||p.r2_key_preview)}" alt="Foto ${p.id}" loading="lazy">${watermarksTile()}<div class="gallery-item-overlay"><span class="gallery-item-badge">$${p.price}</span></div><div class="gallery-item-check"><i class="fas fa-check"></i></div></div>`).join(''):'<div class="empty"><i class="fas fa-camera"></i><p>Sin fotos aún</p></div>'}</div>`;
  const fab=$('#cartFab');if(fab)fab.classList.add('show');
}

function filterPhotos(){const q=($('#searchInput')?.value||'').toLowerCase().trim();document.querySelectorAll('.gallery-item').forEach(i=>{const d=(i.dataset.dorsal||'').toLowerCase();i.style.display=(!q||d.includes(q))?'':'none'})}

// ─── Lightbox + carrusel ───────────────────────────────────
function openLightbox(id){
  const idx=allPhotos.findIndex(x=>x.id===id);
  if(idx<0)return;
  currentLbIdx=idx;
  renderLightbox();
  $('#lightbox').classList.add('active');
}
function renderLightbox(){
  const p=allPhotos[currentLbIdx];
  if(!p)return;
  currentLb=p;
  $('#lightboxImg').src=`/api/photos/serve?key=${encodeURIComponent(p.r2_key_preview)}`;
  $('#lightboxDorsal').textContent=p.dorsal?`Dorsal: ${p.dorsal}`:'';
  $('#lightboxPrice').textContent=`$${p.price}`;
  const cnt=$('#lightboxCounter');
  if(cnt)cnt.textContent=`${currentLbIdx+1} / ${allPhotos.length}`;
  const b=$('#lightboxAdd');
  if(isInCart(p.id)){b.innerHTML='<i class="fas fa-check"></i> En carrito';b.classList.add('added')}
  else{b.innerHTML='<i class="fas fa-cart-plus"></i> Agregar';b.classList.remove('added')}
}
function navLightbox(dir){
  if(!allPhotos.length)return;
  currentLbIdx=(currentLbIdx+dir+allPhotos.length)%allPhotos.length;
  renderLightbox();
}
function closeLightbox(){$('#lightbox').classList.remove('active')}
function addToCartFromLightbox(){if(!currentLb)return;toggleCartPhoto(currentLb);renderLightbox()}

// Swipe touch
function attachSwipe(el){
  let sx=0,sy=0,dx=0,dy=0,swiping=false;
  el.addEventListener('touchstart',e=>{
    if(!el.classList.contains('active'))return;
    const t=e.touches[0];sx=t.clientX;sy=t.clientY;swiping=true;
  },{passive:true});
  el.addEventListener('touchmove',e=>{
    if(!swiping)return;
    const t=e.touches[0];dx=t.clientX-sx;dy=t.clientY-sy;
  },{passive:true});
  el.addEventListener('touchend',()=>{
    if(!swiping)return;
    swiping=false;
    if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5){
      navLightbox(dx<0?1:-1);
    }
    dx=0;dy=0;
  },{passive:true});
}

function isInCart(id){return cart.some(p=>p.id===id)}
function toggleCartPhoto(p){const i=cart.findIndex(x=>x.id===p.id);if(i>=0)cart.splice(i,1);else cart.push({id:p.id,price:p.price,preview:p.thumbnail||p.r2_key_preview,dorsal:p.dorsal});localStorage.setItem('conjoapp_cart',JSON.stringify(cart));updateCartUI();document.querySelectorAll('.gallery-item').forEach(el=>{const oid=el.getAttribute('onclick');if(oid&&oid.includes(String(p.id)))el.classList.toggle('added',isInCart(p.id))})}

function updateCartUI(){
  const c=cart.length,fab=$('#cartFab'),cc=$('#cartCount');
  if(fab)fab.classList.toggle('show',c>0);
  if(cc){cc.textContent=c;cc.classList.toggle('show',c>0)}
  const ci=$('#cartItems');
  if(ci)ci.innerHTML=c?cart.map(p=>`<div class="cart-item"><img src="/api/photos/serve?key=${encodeURIComponent(p.preview)}" class="cart-item-img"><div class="cart-item-info"><div class="cart-item-id">#${p.id} ${p.dorsal?'('+p.dorsal+')':''}</div><div class="cart-item-price">$${p.price}</div></div><button class="cart-item-remove" onclick="removeFromCart(${p.id})">&times;</button></div>`).join(''):'<p style="color:var(--text-muted);text-align:center;padding:20px;">Vacío</p>';
  const sub=cart.reduce((s,p)=>s+p.price,0);let disc=0;
  if(currentEvent?.discount_threshold&&c>=currentEvent.discount_threshold)disc=sub*(currentEvent.discount_percent/100);
  const tot=sub-disc;
  if($('#cartTotal'))$('#cartTotal').textContent=`$${tot.toFixed(2)}`;
  const de=$('#cartDiscount');
  if(de){if(disc>0){de.textContent=`Descuento: -$${disc.toFixed(2)}`;de.classList.add('show')}else de.classList.remove('show')}
  if($('#cartBuy'))$('#cartBuy').disabled=c===0;
}

function removeFromCart(id){cart=cart.filter(p=>p.id!==id);localStorage.setItem('conjoapp_cart',JSON.stringify(cart));updateCartUI();if(currentLb?.id===id)renderLightbox()}
function toggleCart(){$('#cartPanel').classList.toggle('active')}

let screenshotFile=null;
function openCheckout(){
  if(!cart.length)return;
  const sub=cart.reduce((s,p)=>s+p.price,0);let disc=0;
  if(currentEvent?.discount_threshold&&cart.length>=currentEvent.discount_threshold)disc=sub*(currentEvent.discount_percent/100);
  const tot=sub-disc;
  $('#checkoutSummary').innerHTML=`<div class="checkout-row"><span>Fotos:</span><span>${cart.length}</span></div><div class="checkout-row"><span>Subtotal:</span><span>$${sub.toFixed(2)}</span></div>${disc?`<div class="checkout-row"><span>Descuento:</span><span>-$${disc.toFixed(2)}</span></div>`:''}<div class="checkout-total"><span>Total:</span><span>$${tot.toFixed(2)}</span></div>`;
  $('#checkoutModal').classList.add('active');
}

function handleScreenshot(e){const f=e.target.files[0];if(!f)return;screenshotFile=f;const u=$('#checkoutUpload');u.classList.add('has-file');u.innerHTML=`<i class="fas fa-check-circle"></i><p>${f.name}</p>`;checkSend()}
function checkSend(){const b=$('#checkoutSend');if(b)b.disabled=!($('#checkoutName').value.trim()&&$('#checkoutPhone').value.trim()&&screenshotFile)}

async function sendOrder(){
  const name=$('#checkoutName').value.trim(),phone=$('#checkoutPhone').value.trim();
  if(!name||!phone||!screenshotFile)return;
  const ids=cart.map(p=>p.id),sub=cart.reduce((s,p)=>s+p.price,0);
  let disc=0;if(currentEvent?.discount_threshold&&cart.length>=currentEvent.discount_threshold)disc=sub*(currentEvent.discount_percent/100);
  const tot=sub-disc;
  try{
    const fd=new FormData();fd.append('file',screenshotFile);fd.append('event_slug',currentEvent.slug);
    await fetch('/api/photos',{method:'POST',headers:{'Authorization':'Bearer '+(localStorage.getItem('conjoapp_token')||'')},body:fd});
  }catch(e){}
  const r=await fetch('/api/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({event_id:currentEvent.id,client_name:name,client_phone:phone,photo_ids:ids,total_amount:tot,discount_applied:disc})});
  const d=await r.json();
  if(d.success&&d.whatsapp_url){window.open(d.whatsapp_url,'_blank');cart=[];localStorage.setItem('conjoapp_cart','[]');updateCartUI();$('#checkoutModal').classList.remove('active');$('#cartPanel').classList.remove('active');alert('Pedido enviado! El fotógrafo confirmará tu pago.')}
  else alert('Error: '+(d.error||''));
}
