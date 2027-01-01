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
  var handled=false;
  function show() {
    if(handled||document.hidden||!document.body)return;
    handled=true;
    try {
      var date=civilDate(new Date()),id=eventFor(date);
      if(!id)return;
      var key='do-holiday-greeting-day',stamp=date.y+'-'+date.m+'-'+date.d,storage;
      // If neither browser store is usable, skip rather than repeatedly interrupt.
      try {storage=window.localStorage; if(storage.getItem(key)===stamp)return; storage.setItem(key,stamp);}
      catch (_) {try{storage=window.sessionStorage;if(storage.getItem(key)===stamp)return;storage.setItem(key,stamp);}catch(_){return;}}
      var reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var maria=location.hostname.indexOf('by-maria-beauty-store')!==-1;
      var style=document.createElement('style'),card=document.createElement('div'),label=document.createElement('span');
      style.textContent='.do-holiday-greeting{box-sizing:border-box;position:fixed;z-index:2147483000;left:50%;top:12px;transform:translateX(-50%);width:calc(100% - 24px);max-width:440px;padding:17px 20px;overflow:hidden;text-align:center;border:1px solid #e8c778;border-radius:16px;background:#063c39;color:#fff4d5;box-shadow:0 6px 24px rgba(0,0,0,.24);font:600 19px/1.35 system-ui,-apple-system,Arial,sans-serif;pointer-events:none}.do-holiday-greeting.maria{background:#54263c;color:#fff4e8;font-family:Georgia,serif}.do-holiday-greeting.nation{border-top:4px solid #002d62;border-bottom:4px solid #ce1126;background:#fff;color:#002d62}.do-holiday-greeting.quiet{background:#fffaf0;color:#563f24;border:1px solid #dcbf80}.do-holiday-greeting.love{background:#7a294d;color:#fff3f7}.do-holiday-greeting.blue{background:#173e66;color:#edf6ff}.do-holiday-greeting span{position:relative;z-index:1}.do-holiday-greeting i{position:absolute;font:normal 16px/1 Arial,sans-serif;color:#f5cc73;opacity:0;animation:do-holiday-spark 2.6s ease-out 1 both}.do-holiday-greeting.nation i{color:#ce1126}.do-holiday-greeting.quiet i{color:#c39b54}@keyframes do-holiday-spark{0%{opacity:0;transform:translate(0,18px) scale(.5)}20%{opacity:.8}100%{opacity:0;transform:translate(0,-27px) scale(1.05)}}@media(prefers-reduced-motion:reduce){.do-holiday-greeting i{display:none;animation:none}}';
      card.className='do-holiday-greeting '+designs[id][0]+(maria?' maria':'');
      card.setAttribute('role','status');
      label.textContent=(designs[id][0]==='nation'?'🇩🇴 ':'')+greeting(date,document.documentElement.lang,id);
      card.appendChild(label);
      if(!reduced) {
        var count=designs[id][0]==='quiet'?4:12,fire=id==='newyear'||id==='nye';
        for(var i=0;i<count;i++){
          var particle=document.createElement('i');
          particle.setAttribute('aria-hidden','true');
          particle.textContent=designs[id][1];
          particle.style.left=(5+(i*83/(count-1)))+'%';particle.style.top=(22+(i*17%53))+'%';
          particle.style.animationDelay=(i%3)*0.08+'s';
          if(fire){particle.style.animationName='do-holiday-burst';particle.style.setProperty('--dx',(i%2===0?-1:1)*(12+i%4*10)+'px');particle.style.setProperty('--dy',((i%3)-1)*24+'px');}
          card.appendChild(particle);
        }
        if(fire)style.textContent+='@keyframes do-holiday-burst{0%{opacity:0;transform:translate(0,0) scale(.2)}24%{opacity:.9}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.8)}}';
      }
      document.head.appendChild(style);document.body.appendChild(card);
      function remove(){if(card.parentNode)card.parentNode.removeChild(card);if(style.parentNode)style.parentNode.removeChild(style);document.removeEventListener('visibilitychange',hide);}
      function hide(){if(document.hidden)remove();}
      document.addEventListener('visibilitychange',hide);
      setTimeout(remove,3000);
    } catch (_) { /* No holiday greeting is preferable to a broken page. */ }
  }
  function ready(){if(document.hidden){document.addEventListener('visibilitychange',function visible(){if(!document.hidden){document.removeEventListener('visibilitychange',visible);show();}});}else show();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready);else ready();
}());
