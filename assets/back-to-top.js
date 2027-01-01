(()=>{if(document.querySelector('.back-to-top'))return;
 const names={de:'Nach oben',en:'Back to top',es:'Volver arriba',fr:'Retour en haut',ht:'Monte anlè'};
 const css=document.createElement('link');css.rel='stylesheet';css.href='/assets/back-to-top.css';document.head.append(css);
 const b=document.createElement('button');b.type='button';b.className='back-to-top';b.hidden=true;
 const label=names[document.documentElement.lang.toLowerCase().split('-')[0]]||names.es;b.setAttribute('aria-label',label);b.title=label;b.textContent='↑';document.body.append(b);
 const update=()=>{b.hidden=window.scrollY<400};window.addEventListener('scroll',update,{passive:true});window.addEventListener('pageshow',update);update();
 b.addEventListener('click',()=>{const target=document.querySelector('h1')||document.body;if(!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1');target.focus({preventScroll:true});window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})});
})();

/* Reuse the annual greetings on guide and other pages without a direct include. */
(function(){function add(){if(document.querySelector('script[src^="/assets/holiday-greeting.js"]'))return;var s=document.createElement('script');s.src='/assets/holiday-greeting.js?v=1';s.defer=true;document.head.appendChild(s);}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',add);else add();}());
