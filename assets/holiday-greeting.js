/* Annual Dominican greetings. No remote dependencies; normal page remains usable on failure. */
(function () {
  'use strict';
  var DAY = 86400000;
  var TZ = 'America/Santo_Domingo';
  function civilDate(now, forceFallback) {
    if (!forceFallback) {
      try {
        var parts = new Intl.DateTimeFormat('en-US', {timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
        var p = {}, i;
        for (i=0;i<parts.length;i++) p[parts[i].type]=Number(parts[i].value);
        if (p.year && p.month && p.day) return {y:p.year,m:p.month,d:p.day};
      } catch (_) {}
    }
    // Santo Domingo uses UTC-04, without seasonal clock changes.
    var local = new Date(now.getTime()-4*3600000);
    return {y:local.getUTCFullYear(),m:local.getUTCMonth()+1,d:local.getUTCDate()};
  }
  function easter(y) {
    // Gregorian computus (Meeus/Jones/Butcher).
    var a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,
        f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,
        i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),
        n=h+l-7*m+114;
    return Date.UTC(y,Math.floor(n/31)-1,n%31+1);
  }
  function lastSunday(y,m) {
    var last=new Date(Date.UTC(y,m,0));
    return last.getUTCDate()-last.getUTCDay();
  }
  function eventFor(d) {
    var m=d.m,n=d.d,y=d.y,t=Date.UTC(y,m-1,n),pascha=easter(y),delta=(t-pascha)/DAY;
    if(m===1&&n<=3) return 'newyear';
    if(m===1&&n===6) return 'kings';
    if(m===1&&n===21) return 'altagracia';
    if(m===1&&n===26) return 'duarte';
    if(m===2&&n===14) return 'valentine';
    if(m===2&&n===27) return 'independence';
    if(delta>=-7&&delta<=0) return 'easter';
    if(m===5&&n===1) return 'labor';
    if(delta===60) return 'corpus';
    if(m===5&&n===lastSunday(y,5)) return 'mother';
    if(m===7&&n===lastSunday(y,7)) return 'father';
    if(m===8&&n===16) return 'restoration';
    if(m===9&&n===24) return 'mercedes';
    if(m===11&&n===6) return 'constitution';
    if(m===12&&n>=24&&n<=26) return 'christmas';
    if(m===12&&n===31) return 'nye';
    return null;
  }
  // Spanish / English / German / French / Haitian Creole.
  var words = {
    newyear:['¡Feliz Año Nuevo!','Happy New Year!','Frohes neues Jahr!','Bonne année !','Bòn ane!'],
    kings:['¡Feliz Día de Reyes!','Happy Three Kings’ Day!','Frohen Dreikönigstag!','Joyeuse Épiphanie !','Bòn fèt Twa Wa!'],
    altagracia:['Día de la Virgen de la Altagracia','Our Lady of Altagracia Day','Tag der Virgen de la Altagracia','Fête de Notre-Dame d’Altagracia','Fèt Vyèj Altagras'],
    duarte:['En honor a Juan Pablo Duarte','In honor of Juan Pablo Duarte','Zu Ehren von Juan Pablo Duarte','En hommage à Juan Pablo Duarte','Nan onè Juan Pablo Duarte'],
    valentine:['¡Feliz San Valentín!','Happy Valentine’s Day!','Alles Liebe zum Valentinstag!','Joyeuse Saint-Valentin !','Bòn fèt Sen Valanten!'],
    independence:['¡Feliz Día de la Independencia!','Happy Independence Day!','Frohen Unabhängigkeitstag!','Bonne fête de l’Indépendance !','Bòn fèt Endepandans!'],
    easter:['Que tengas una Semana Santa en paz','Wishing you a peaceful Holy Week','Eine friedvolle Karwoche','Une Semaine sainte paisible','Bòn Semèn Sent nan lapè'],
    resurrection:['¡Felices Pascuas!','Happy Easter!','Frohe Ostern!','Joyeuses Pâques !','Bòn fèt Pak!'],
    labor:['¡Feliz Día del Trabajo!','Happy Labor Day!','Alles Gute zum Tag der Arbeit!','Bonne fête du Travail !','Bòn fèt Travay!'],
    corpus:['Corpus Christi · Paz y esperanza','Corpus Christi · Peace and hope','Fronleichnam · Frieden und Hoffnung','Fête-Dieu · Paix et espoir','Fèt Dye · Lapè ak espwa'],
    mother:['¡Feliz Día de las Madres!','Happy Mother’s Day!','Alles Liebe zum Muttertag!','Bonne fête des Mères !','Bòn fèt Manman!'],
    father:['¡Feliz Día de los Padres!','Happy Father’s Day!','Alles Gute zum Vatertag!','Bonne fête des Pères !','Bòn fèt Papa!'],
    restoration:['Día de la Restauración','Restoration Day','Tag der Wiederherstellung der Republik','Jour de la Restauration','Jounen Retablisman Repiblik la'],
    mercedes:['Día de la Virgen de las Mercedes','Our Lady of Mercy Day','Tag der Virgen de las Mercedes','Fête de Notre-Dame de la Merci','Fèt Vyèj Las Mèsedès'],
    constitution:['Día de la Constitución','Constitution Day','Tag der Verfassung','Jour de la Constitution','Jounen Konstitisyon an'],
    christmas:['¡Feliz Navidad!','Merry Christmas!','Frohe Weihnachten!','Joyeux Noël !','Jwaye Nwèl!'],
    nye:['¡Feliz Nochevieja!','Happy New Year’s Eve!','Einen guten Rutsch!','Bon réveillon !','Bòn lavèy nouvèl ane!']
  };
  var designs={newyear:['gold','✦'],kings:['gold','✧'],altagracia:['quiet','✧'],duarte:['nation','✦'],valentine:['love','♥'],independence:['nation','✦'],easter:['quiet','✧'],labor:['gold','★'],corpus:['quiet','✧'],mother:['love','✿'],father:['blue','♥'],restoration:['nation','✦'],mercedes:['quiet','✧'],constitution:['nation','✦'],christmas:['gold','✧'],nye:['gold','✦']};
  function greeting(d,lang,id) {
    var languages=['es','en','de','fr','ht'],i=languages.indexOf(String(lang||'es').toLowerCase().split('-')[0]);
    if(i<0)i=0;
    var key=id==='easter'&&Date.UTC(d.y,d.m-1,d.d)===easter(d.y)?'resurrection':id;
    return words[key][i]+(id==='newyear'?' '+d.y:'');
  }
  if(typeof module==='object'&&module.exports){module.exports={civilDate:civilDate,easter:easter,lastSunday:lastSunday,eventFor:eventFor,greeting:greeting};return;}
  if(typeof document==='undefined'||typeof window==='undefined')return;
  // Each occasion has its own palette, motif and accent. Dark text/light surfaces remain legible.
  var themes={
    newyear:['#fff3df','#f7dfb3','#623c16','#b37b24','✦'],
    kings:['#fff6df','#f1e4ff','#52365f','#a37329','♛'],
    altagracia:['#eff5ff','#fffaf0','#294a77','#af8741','✧'],
    duarte:['#eef4fc','#fff','#002d62','#ce1126','✦'],
    valentine:['#fff0f5','#f8d1de','#7b2447','#b83c6a','♥'],
    independence:['#e8f1fd','#fff','#002d62','#ce1126','✦'],
    easter:['#faf4e9','#eee5f6','#544065','#977a47','✧'],
    labor:['#eaf5ee','#fff5da','#254e3b','#65843f','★'],
    corpus:['#fffae9','#f1e5c7','#604b2b','#a88039','✧'],
    mother:['#fff1f4','#f4e3fa','#722f56','#ad5485','✿'],
    father:['#e5f1f8','#f4f5ff','#25476c','#477b9e','◆'],
    restoration:['#fdf0ef','#fff','#002d62','#ce1126','✦'],
    mercedes:['#f5f0ff','#fffaf0','#51406e','#a99155','✧'],
    constitution:['#eef0f7','#fff','#002d62','#ce1126','◆'],
    christmas:['#edf5e9','#fff1e0','#295340','#b13d45','✶'],
    nye:['#f0e9fa','#fff0d6','#4c315f','#b57d2f','✦']
  };
  var stampDate=civilDate(new Date()),id=eventFor(stampDate);
  if(!id)return;
  var script=document.currentScript;
  if(!script&&document.scripts&&document.scripts.length){var lastScript=document.scripts[document.scripts.length-1];if(lastScript.getAttribute('data-holiday-placement')==='main')script=lastScript;}
  var maria=script&&script.getAttribute('data-holiday-site')==='maria'||location.hostname.indexOf('by-maria-beauty-store')!==-1;
  var national=/^(duarte|independence|restoration|constitution)$/.test(id);
  var quiet=/^(altagracia|easter|corpus|mercedes)$/.test(id);
  var t=themes[id], card, label, dateLabel, animated=false, timer, observer;
  function lang(){return document.documentElement.lang||'es';}
  function dateText(d,l){
    try{return new Intl.DateTimeFormat(l,{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}).format(new Date(Date.UTC(d.y,d.m-1,d.d)));}
    catch(_){return d.d+'/'+d.m+'/'+d.y;}
  }
  function updateLanguage(){
    label.textContent=greeting(stampDate,lang(),id);
    dateLabel.textContent=dateText(stampDate,lang());
  }
  function stop(){
    if(timer){clearTimeout(timer);timer=null;}
    if(!card)return;
    card.className=card.className.replace(/ do-holiday-animate/g,'');
    var sparks=card.querySelectorAll('.do-holiday-spark'),i;
    for(i=sparks.length-1;i>=0;i--)if(sparks[i].parentNode)sparks[i].parentNode.removeChild(sparks[i]);
  }
  function animate(){
    if(animated||document.hidden||!card)return;
    animated=true;
    if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    var key='do-holiday-greeting-day',stamp=stampDate.y+'-'+stampDate.m+'-'+stampDate.d;
    // Keep the daily key shared with the previous version. Storage failure disables motion, not the greeting.
    try{var storage=window.localStorage;if(storage.getItem(key)===stamp)return;storage.setItem(key,stamp);}
    catch(_){return;}
    card.className+=' do-holiday-animate';
    var count=quiet?4:8,particle,i;
    for(i=0;i<count;i++){
      particle=document.createElement('i');
      particle.className='do-holiday-spark';
      particle.setAttribute('aria-hidden','true');
      particle.textContent=t[4];
      particle.style.left=(7+i*86/(count-1))+'%';
      particle.style.top=(22+(i*17%53))+'%';
      particle.style.animationDelay=(i%3)*.10+'s';
      card.appendChild(particle);
    }
    timer=setTimeout(stop,3000);
  }
  function visibility(){if(document.hidden)stop();else animate();}
  function render(){
    if(card||!document.body)return;
    try{
      var style=document.createElement('style');
      style.textContent=
        '.do-holiday-greeting{box-sizing:border-box;position:relative;isolation:isolate;overflow:hidden;display:block;margin:0 auto 12px;width:100%;max-width:1280px;padding:20px 70px;text-align:center;border:1px solid '+t[1]+';border-bottom:3px solid '+t[3]+';border-radius:0 0 16px 16px;background:'+t[0]+';background-image:linear-gradient(115deg,'+t[0]+','+t[1]+','+t[0]+');color:'+t[2]+';font:600 24px/1.26 system-ui,-apple-system,Arial,sans-serif;overflow-wrap:break-word}'+
        '.do-holiday-greeting.maria{max-width:1120px;font-family:Georgia,serif;border-radius:0 0 20px 20px;letter-spacing:.015em}'+
        '.do-holiday-greeting.nation{border-top:5px solid #002d62;border-bottom:5px solid #ce1126;border-left:1px solid #d5ddea;border-right:1px solid #d5ddea}'+
        '.do-holiday-greeting .do-holiday-title{display:block;position:relative;z-index:1;font-size:inherit;font-weight:700;color:inherit;margin:0;line-height:1.26}'+
        '.do-holiday-greeting .do-holiday-date{display:block;position:relative;z-index:1;font:500 13px/1.4 Arial,sans-serif;color:inherit;margin:6px 0 0}'+
        '.do-holiday-greeting .do-holiday-motif{position:absolute;top:50%;margin-top:-18px;color:'+t[3]+';font:normal 36px/1 Georgia,serif;pointer-events:none;opacity:.8}'+
        '.do-holiday-greeting .do-holiday-left{left:23px}.do-holiday-greeting .do-holiday-right{right:23px}'+
        '.do-holiday-greeting.nation .do-holiday-motif{font-size:29px;opacity:1}'+
        '.do-holiday-greeting .do-holiday-spark{pointer-events:none;z-index:0;position:absolute;color:'+t[3]+';opacity:0;font:normal 19px/1 Arial,sans-serif;animation:do-holiday-spark 2.6s ease-out 1 both}'+
        '@keyframes do-holiday-spark{0%{opacity:0;transform:translateY(14px) scale(.5)}22%{opacity:.75}100%{opacity:0;transform:translateY(-28px) scale(1.05)}}'+
        '@media(max-width:600px){.do-holiday-greeting{padding:16px 38px;margin-bottom:8px;font-size:20px;border-radius:0 0 12px 12px}.do-holiday-greeting.maria{border-radius:0 0 12px 12px}.do-holiday-greeting .do-holiday-motif{font-size:23px;margin-top:-12px}.do-holiday-greeting.nation .do-holiday-motif{font-size:20px}.do-holiday-greeting .do-holiday-left{left:9px}.do-holiday-greeting .do-holiday-right{right:9px}.do-holiday-greeting .do-holiday-date{font-size:12px}}'+
        '@media(prefers-reduced-motion:reduce){.do-holiday-greeting .do-holiday-spark{display:none;animation:none}}';
      card=document.createElement('section');
      card.className='do-holiday-greeting do-holiday-'+id+(maria?' maria':'')+(national?' nation':'')+(quiet?' quiet':'');
      card.setAttribute('aria-label',greeting(stampDate,lang(),id));
      label=document.createElement('span');label.className='do-holiday-title';
      dateLabel=document.createElement('span');dateLabel.className='do-holiday-date';
      var left=document.createElement('span'),right=document.createElement('span');
      left.className='do-holiday-motif do-holiday-left';right.className='do-holiday-motif do-holiday-right';
      left.setAttribute('aria-hidden','true');right.setAttribute('aria-hidden','true');
      left.textContent=right.textContent=national?'🇩🇴':t[4];
      card.appendChild(label);card.appendChild(dateLabel);card.appendChild(left);card.appendChild(right);
      updateLanguage();
      document.head.appendChild(style);
      // Parser-blocking include inside main: reserve the banner before content below exists.
      // Shared late-loading guide pages get a normal-flow footer greeting instead of shifting existing content.
      if(script&&script.getAttribute('data-holiday-placement')==='main'&&script.parentNode)script.parentNode.insertBefore(card,script);
      else document.body.appendChild(card);
      if(window.MutationObserver){
        observer=new window.MutationObserver(function(){updateLanguage();card.setAttribute('aria-label',label.textContent);});
        observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
      }
      document.addEventListener('visibilitychange',visibility);
      animate();
    }catch(_){if(card&&card.parentNode)card.parentNode.removeChild(card);}
  }
  if(document.body)render();else document.addEventListener('DOMContentLoaded',render);
}());
