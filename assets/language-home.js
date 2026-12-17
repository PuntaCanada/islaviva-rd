// Stable canonical homepage; recommend a language without changing the URL.
(function(){
 if(location.pathname!=='/' && location.pathname!=='/index.html')return;
 const supported=new Set(['es','de','en','fr','ht']);
 let preferred='';
 try{const choice=localStorage.getItem('islaviva-language-choice');if(supported.has(choice))preferred=choice}catch(e){}
 if(!preferred){for(const candidate of navigator.languages||[navigator.language||'']){
  const code=String(candidate).toLowerCase().split(/[-_]/)[0];if(supported.has(code)){preferred=code;break}
 }}
 if(!preferred||preferred==='es')return;
 document.addEventListener('DOMContentLoaded',()=>{
  const link=document.querySelector('[data-set-language="'+preferred+'"]');
  if(link)link.classList.add('language-suggested');
  if(link?.closest('details'))link.closest('details').querySelector('summary')?.classList.add('language-suggested');
 });
})();
