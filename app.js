(function(){
"use strict";
/* ---------- basics ---------- */
const CFG=window.APP_CONFIG||{}, DEMO=!CFG.apiKey, TOTAL=75;
const NAME={julia:"Julia",luke:"Luke"}, CLS={julia:"j",luke:"l"}, HEX={julia:"#C9184A",luke:"#1769A0"}, WHO=["julia","luke"];
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const today=()=>{const d=new Date();return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())};
const ms=d=>Date.parse(d+"T00:00:00Z");
const add=(d,n)=>new Date(ms(d)+n*864e5).toISOString().slice(0,10);
const diff=(a,b)=>Math.round((ms(b)-ms(a))/864e5);
const fmt=(d,o)=>new Date(ms(d)).toLocaleDateString("en-US",Object.assign({timeZone:"UTC"},o||{weekday:"long",month:"long",day:"numeric"}));
const short=d=>fmt(d,{month:"short",day:"numeric"});
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const plural=(n,w)=>n+" "+w+(n===1?"":"s");
const DEFAULTS={start:"2027-01-01",rules:[
 {id:"workout",name:"Workout 1",detail:"",kind:"move",crit:{julia:"Higher intensity. 45 min, or 30+ if the other one is 45"},who:"both"},
 {id:"walk",name:"Workout 2",detail:"",kind:"move",crit:{julia:"Lower intensity. 30+ min, or 45 if the other one is 30"},who:"both"},
 {id:"diet",name:"Follow a structured diet",detail:"Zero cheat meals, zero alcohol",kind:"check",who:"both"},
 {id:"water",name:"Gallon of water",detail:"",kind:"count",goal:128,step:16,unit:"oz",who:"both"},
 {id:"read",name:"Read 10 pages of nonfiction",detail:"",kind:"check",who:"both"}]};

/* ---------- state ---------- */
const S={me:null,ch:null,days:{},photos:{},books:{},goals:{},weighins:{},myw:{}};
const ui={tab:"today",view:"julia",day:null,hist:null,edit:null,filter:"all",x:"sleep",y:"energy",scrub:null,auth:"loading",err:"",pend:{kind:"progress"}};
let store, lastHTML="";

/* ---------- storage: preview (this device) ---------- */
function demoStore(){
  const K="our75-preview"; let d={};
  try{d=JSON.parse(localStorage.getItem(K))||{}}catch(e){}
  Object.assign(S,{ch:JSON.parse(JSON.stringify(DEFAULTS)),me:"julia"},d);
  const save=()=>{try{localStorage.setItem(K,JSON.stringify({ch:S.ch,days:S.days,photos:S.photos,books:S.books,goals:S.goals,weighins:S.weighins,myw:S.myw,sample:S.sample}))}catch(e){} render()};
  return {
    start(){ui.auth="in";ui.view="julia";render()},
    day(w,date,p){const k=w+"_"+date,c=S.days[k]||(S.days[k]={});for(const a in p)c[a]=Object.assign({},c[a],p[a]);save()},
    ch(c){S.ch=c;save()}, put(col,id,v){S[col][id]=Object.assign({id},S[col][id],v);save()}, del(col,id){delete S[col][id];save()},
    weigh(date,lb){if(lb==null)delete S.myw[date];else S.myw[date]=lb;S.weighins[S.me]=sharedWeight(S.me,S.myw);save();return true},
    openPhotos(){}, dayPhotos(){}, signOut(){},
    sample(on){ S.days={};S.photos={};S.books={};S.goals={};S.weighins={};S.myw={};S.sample=on;S.ch=JSON.parse(JSON.stringify(DEFAULTS)); if(on)fillSample(); ui.day=null; save(); }
  };
}
function fillSample(){
  let s=7;const R=()=>(s=(s*16807)%2147483647)/2147483647;
  S.ch.start=add(today(),-33);
  for(const w of WHO)for(let i=0;i<=33;i++){
    const date=add(S.ch.start,i),prev=(S.days[w+"_"+add(date,-1)]||{f:{}}).f.screen||200,last=i===33;
    const screen=Math.round(250-i*2.2+(R()-.5)*130),sleep=Math.round((8.6-prev/150+(R()-.5)*1.1)*2)/2;
    const lev=v=>Math.max(1,Math.min(5,Math.round(v)));
    const f={};if(!last)f.screen=screen;
    if(i>=0){f.sleep=sleep;f.energy=lev(sleep*1.1-4.4+(R()-.5)*1.2);f.mood=lev(3.4+(R()-.5)*2.6);
      const done={},amt={};
      for(const r of S.ch.rules){const ok=R()>(last?.5:.07);done[r.id]=ok;if(r.id==="water")amt.water=ok?128:16*(3+Math.floor(R()*4));
        if(r.kind==="move"&&ok){f["m_"+r.id]=(r.id==="walk"?30:45)+5*Math.floor(R()*4);f["a_"+r.id]=r.id==="walk"?"Beltline walk":["Gym class","Dumbbells","Bike"][Math.floor(R()*3)]}}
      S.days[w+"_"+date]={done,amt,f};
    } else S.days[w+"_"+date]={f};
  }
  for(const [i,v,q] of [[1,0,0],[8,-1.2,-2],[15,-2.4,-1.6],[22,-2.1,-3.4],[29,-3.6,-4.8]]){S.myw[dateOf(i)]=200+v;(S.weighins.luke=S.weighins.luke||{who:"luke",d:{}}).d[dateOf(i)]=q}
  S.weighins.julia=sharedWeight("julia",S.myw);
  S.books={a:{id:"a",title:"Atomic Habits",author:"James Clear",by:"julia",done:false,at:1}};
}
/* ---------- storage: shared (Firebase) ---------- */
async function cloudStore(){
  const V="https://www.gstatic.com/firebasejs/13.5.1/";
  const [A,U,F]=await Promise.all([import(V+"firebase-app.js"),import(V+"firebase-auth.js"),import(V+"firebase-firestore.js")]);
  const app=A.initializeApp({apiKey:CFG.apiKey,authDomain:CFG.authDomain,projectId:CFG.projectId,appId:CFG.appId}), auth=U.getAuth(app);
  let db;
  try{db=F.initializeFirestore(app,{localCache:F.persistentLocalCache({tabManager:F.persistentMultipleTabManager()})})}catch(e){db=F.getFirestore(app)}
  if(CFG.emulator){U.connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});F.connectFirestoreEmulator(db,"127.0.0.1",8080)}
  let subs=[],pSub=null,dSub=null,user=null,allPhotos=false;
  const fail=e=>{
    if(e.code==="permission-denied"){ if(!S.ch){ui.auth="blocked";render(true)} else toast("That didn't save. This account doesn't have access.") }
    else toast("Couldn't save or load just now. Check your connection.");
  };
  const col=(name,key)=>F.onSnapshot(F.collection(db,name),q=>{const o={};q.forEach(d=>o[d.id]=Object.assign({id:d.id},d.data()));S[key||name]=o;render()},fail);
  function stop(){subs.forEach(f=>f());subs=[];pSub&&pSub();dSub&&dSub();pSub=dSub=null;allPhotos=false;Object.assign(S,{me:null,ch:null,days:{},photos:{},books:{},goals:{},weighins:{},myw:{},mywReady:false})}
  const api={
    start(){U.onAuthStateChanged(auth,u=>{
      stop();user=u;
      if(!u){ui.auth="out";render(true);return}
      ui.auth="loading";render(true);
      subs.push(F.onSnapshot(F.doc(db,"people",u.uid),d=>{
        if(!d.exists()){ if(!d.metadata.fromCache&&!S.me){ui.auth="pick";render(true)} return }
        const first=!S.me;S.me=d.data().who;if(first){ui.view=S.me}ui.auth="in";render(true)},fail));
      subs.push(F.onSnapshot(F.doc(db,"challenge","main"),d=>{
        if(d.exists()){S.ch=d.data();render()} else if(!d.metadata.fromCache&&!S.ch)F.runTransaction(db,async t=>{const x=await t.get(d.ref);if(!x.exists())t.set(d.ref,DEFAULTS)}).catch(fail)},fail));
      // if the live connection stalls while opening, ask the database directly
      const wd=setTimeout(async()=>{if(user!==u||(S.me&&S.ch)||ui.auth==="blocked")return;
        try{const [a,b]=await Promise.all([F.getDocFromServer(F.doc(db,"people",u.uid)),F.getDocFromServer(F.doc(db,"challenge","main"))]);if(user!==u)return;
          if(a.exists()&&!S.me){S.me=ui.view=a.data().who;ui.auth="in"}if(b.exists()&&!S.ch)S.ch=b.data();render(true)}catch(e){}
        if(!S.ch||ui.auth==="loading"){ui.slow=true;render(true)}},5000);subs.push(()=>clearTimeout(wd));
      subs.push(col("days"),col("books"),col("goals"),col("weighins"));
      // exact weights: only this account can read its own
      subs.push(F.onSnapshot(F.doc(db,"weights",u.uid),d=>{S.myw=d.exists()&&d.data().log||{};S.mywReady=true;render()},()=>{}));
    })},
    signIn:(e,p)=>U.signInWithEmailAndPassword(auth,e,p), reset:e=>U.sendPasswordResetEmail(auth,e),
    signOut:()=>U.signOut(auth),
    claim:w=>{S.me=ui.view=w;ui.auth="in";render(true);return F.setDoc(F.doc(db,"people",user.uid),{who:w}).catch(fail)},
    day:(w,date,p)=>{F.setDoc(F.doc(db,"days",w+"_"+date),p,{merge:true}).catch(fail)},
    ch:c=>{F.setDoc(F.doc(db,"challenge","main"),c).catch(fail)},
    put:(c,id,v)=>{F.setDoc(F.doc(db,c,id),v,{merge:true}).catch(fail)},
    del:(c,id)=>{F.deleteDoc(F.doc(db,c,id)).catch(fail)},
    weigh(date,lb){if(!S.mywReady){toast("Still loading your past weigh-ins. Try again in a moment.");return false}const log=Object.assign({},S.myw);if(lb==null)delete log[date];else log[date]=lb;const b=F.writeBatch(db);
      b.set(F.doc(db,"weights",user.uid),{log:{[date]:lb==null?F.deleteField():lb}},{merge:true});b.set(F.doc(db,"weighins",S.me),sharedWeight(S.me,log));b.commit().catch(fail);return true},
    openPhotos(){if(allPhotos)return;allPhotos=true;if(dSub){dSub();dSub=null}pSub=col("photos")},
    dayPhotos(date){if(allPhotos||api._d===date&&dSub)return;api._d=date;if(dSub)dSub();
      dSub=F.onSnapshot(F.query(F.collection(db,"photos"),F.where("date","==",date)),q=>{if(allPhotos)return;const o={};q.forEach(d=>o[d.id]=Object.assign({id:d.id},d.data()));S.photos=o;render()},fail)}
  };
  return api;
}

/* ---------- reading the data ---------- */
const get=(w,date)=>{const d=S.days[w+"_"+date]||{};return {done:d.done||{},amt:d.amt||{},f:d.f||{}}};
// what a rule means for one person: their own wording from Goals, or the starting text
const startCrit=(w,id)=>{const q=S.ch.rules.find(x=>x.id===id);return q&&q.crit&&q.crit[w]||""};
const crit=(w,id)=>{const v=get(w,"plan").f["c_"+id];return v==null?startCrit(w,id):String(v).trim()};
const critLines=(r,ps)=>{const o=ps.filter(w=>r.who==="both"||r.who===w).map(w=>[w,crit(w,r.id)]);if(!o.some(x=>x[1]))return "";return o.map(x=>'<small class="crit '+CLS[x[0]]+'"><b>'+NAME[x[0]]+':</b> '+esc(x[1]||"not set yet")+'</small>').join("")};
const rulesFor=(w,date)=>S.ch.rules.filter(r=>(r.who==="both"||r.who===w)&&(!r.from||r.from<=date)&&(!r.until||date<=r.until));
const dateOf=n=>add(S.ch.start,n-1), numOf=d=>diff(S.ch.start,d)+1;
const elapsed=()=>Math.max(0,Math.min(TOTAL,numOf(today())));
const frac=(w,date)=>{const r=rulesFor(w,date);return r.length?r.filter(x=>get(w,date).done[x.id]).length/r.length:0};
function streaks(test){ // today still counts as in progress, so it never breaks a streak early
  const n=elapsed();let run=0,best=0,hit=0;
  for(let i=1;i<=n;i++){const d=dateOf(i);if(test(d)){run++;hit++;best=Math.max(best,run)}else if(d!==today())run=0}
  return {now:run,best,hit};
}
const ruleOn=(w,id)=>d=>!!get(w,d).done[id];
// what the other person gets: the change since the first weigh-in, never the weight
function sharedWeight(w,log){const k=Object.keys(log).sort(),d={};for(const x of k)d[x]=Math.round((log[x]-log[k[0]])*10)/10;return {who:w,d}}
const wlog=w=>(S.weighins[w]||{}).d||{};
const wdates=w=>Object.keys(wlog(w)).sort();
const wnow=w=>{const k=wdates(w);return k.length?wlog(w)[k[k.length-1]]:0};
const signed=v=>v===0?"0 lb":(v>0?"+":"-")+Math.abs(v)+" lb";
const METRIC={
  weight:{n:"Weight change",u:" lb",signed:true,g:(w,d)=>{const v=wlog(w)[d];return v==null?null:v}},
  done:{n:"Checklist done",u:"%",max:100,g:(w,d)=>d<=today()&&numOf(d)>0&&S.days[w+"_"+d]?Math.round(frac(w,d)*100):null},
  water:{n:"Water",u:" oz",g:(w,d)=>{const v=get(w,d).amt.water;return v==null?null:v}},
  move:{n:"Active minutes",u:" min",g:(w,d)=>{const f=get(w,d).f;let t=0,a=0;for(const k in f)if(k.startsWith("m_")&&f[k]!==""&&f[k]!=null){t+=+f[k];a=1}return a?t:null}},
  sleep:{n:"Sleep",u:" hr",g:(w,d)=>num(get(w,d).f.sleep)},
  energy:{n:"Energy",u:" of 5",max:5,g:(w,d)=>num(get(w,d).f.energy)},
  mood:{n:"Mood",u:" of 5",max:5,g:(w,d)=>num(get(w,d).f.mood)},
  screen:{n:"Screen time",u:" hr",g:(w,d)=>{const v=num(get(w,d).f.screen);return v==null?null:Math.round(v/6)/10}},
  prev:{n:"Screen time the day before",u:" hr",g:(w,d)=>METRIC.screen.g(w,add(d,-1))}
};
function num(v){return v===""||v==null||isNaN(v)?null:+v}
const hm=m=>m==null?"Not logged":Math.floor(m/60)+"h "+(m%60)+"m";
const people=()=>ui.view==="both"?WHO:[ui.view];

/* ---------- pieces ---------- */
const TICK='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l5 5L19 7"/></svg>';
function patch(n,fills,o){ // one quilt square: two triangles, turned to make pinwheels
  const c=(n-1)%(o.cols||15),r=Math.floor((n-1)/(o.cols||15)),k=(c%2)+(r%2)*2;
  const T=[["0,0 40,0 0,40","40,0 40,40 0,40"],["0,0 40,0 40,40","0,0 40,40 0,40"],["40,40 0,40 0,0","40,40 40,0 0,0"],["40,40 0,40 40,0","0,40 0,0 40,0"]][k];
  if(fills[0]===fills[1]||fills[0].c===fills[1].c){const f=fills[0];return '<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" fill="#F4D8DD"/>'+(f.v?'<rect width="40" height="40" fill="'+f.c+'" fill-opacity="'+(f.v>=1?1:(.15+.45*f.v).toFixed(2))+'"/>':"")+(f.v>=1&&!o.plain?'<circle cx="20" cy="20" r="5" fill="#F6D77A"/>':"")+'</svg>'}
  const tri=(p,f)=>'<polygon points="'+p+'" fill="#F4D8DD"/>'+(f.v?'<polygon points="'+p+'" fill="'+f.c+'" fill-opacity="'+(f.v>=1?1:(.15+.45*f.v).toFixed(2))+'"/>':"");
  const full=fills.every(f=>f.v>=1);
  return '<svg viewBox="0 0 40 40" aria-hidden="true">'+tri(T[0],fills[0])+tri(T[1],fills[1])+(full&&!o.plain?'<circle cx="20" cy="20" r="5" fill="#F6D77A"/>':"")+'</svg>';
}
function quilt(value,big){
  let h='<div class="quilt'+(big?" big":"")+'">';const t=today();
  for(let n=1;n<=TOTAL;n++){const d=dateOf(n),ps=people(),fs=ps.map(w=>({c:HEX[w],v:d<=t?value(w,d):0}));
    const lab="Day "+n+", "+short(d)+(d<=t?": "+ps.map((w,i)=>NAME[w]+" "+Math.round(fs[i].v*100)+"%").join(", "):"");
    h+='<button class="patch'+(d===ui.day&&!big?" sel":"")+'" data-act="go" data-d="'+d+'" aria-label="'+lab+'"'+(d>t?" disabled":"")+(big?"":' tabindex="-1"')+'>'+patch(n,fs[1]?fs:[fs[0],fs[0]],{cols:big&&innerWidth<760?7:15,plain:big})+(big?"<b>"+n+"</b>":"")+'</button>'}
  return h+'</div>';
}
const key=()=>'<div class="key">'+people().map(w=>'<span class="'+CLS[w]+'"><i></i>'+NAME[w]+'</span>').join("")+'<span>Paler means partly done. A yellow button means every rule was hit.</span></div>';
function steps(r){const n=Math.min(16,Math.max(1,Math.ceil(r.goal/(r.step||1))));return {n,s:r.goal/n}}
function counter(r,w){
  const {n,s}=steps(r),v=get(w,ui.day).amt[r.id]||0;let h='<div class="'+(r.id==="water"?"glasses":"dots")+'">';
  for(let i=1;i<=n;i++){const on=v>=s*i-.001,a='data-act="amt" data-w="'+w+'" data-r="'+esc(r.id)+'" data-v="'+(Math.round(s*i*100)/100)+'" aria-pressed="'+on+'" aria-label="'+NAME[w]+", "+Math.round(s*i)+" "+esc(r.unit)+'"';
    h+=r.id==="water"?'<button class="glass" '+a+'><svg viewBox="0 0 36 44" aria-hidden="true">'+(on?'<path d="M6.4 12h23.2L27 40H9z" fill="'+HEX[w]+'"/>':"")+'<path d="M4 3h28l-3.6 38H7.6z" fill="none" stroke="'+HEX[w]+'" stroke-width="2.5" stroke-linejoin="round"/></svg>'+Math.round(s*i)+'</button>':'<button class="dot" '+a+'></button>'}
  return h+'</div>';
}
function checklist(){
  const ps=people(),both=ps.length>1,rs=S.ch.rules.filter(r=>ps.some(w=>rulesFor(w,ui.day).includes(r)));
  const has=(w,r)=>rulesFor(w,ui.day).includes(r);
  let h='<section class="card list '+(both?"both":CLS[ps[0]])+'"><header><h2>'+(ui.day===today()?"Today's checklist":"Checklist")+'</h2>'+(both?"":'<span>'+rs.filter(r=>get(ps[0],ui.day).done[r.id]).length+" of "+rs.length+'</span>')+'</header>';
  if(both)h+='<div class="cols">'+WHO.map(w=>'<span class="'+CLS[w]+'">'+NAME[w]+'</span>').join("")+'</div>';
  h+='<ul>';
  for(const r of rs){const lab='<span>'+esc(r.name)+(r.detail?'<small>'+esc(r.detail)+'</small>':"")+(both?critLines(r,WHO):crit(ps[0],r.id)?'<small>'+esc(crit(ps[0],r.id))+'</small>':"")+'</span>';
    h+='<li>'+(both?'<div class="lab">'+lab+'</div>'+WHO.map(w=>has(w,r)?'<button class="tick '+CLS[w]+'" data-act="tick" data-w="'+w+'" data-r="'+esc(r.id)+'" aria-pressed="'+!!get(w,ui.day).done[r.id]+'" aria-label="'+NAME[w]+": "+esc(r.name)+'"><span class="box">'+TICK+'</span></button>':'<span class="tick"></span>').join("")
      :'<button class="row" data-act="tick" data-w="'+ps[0]+'" data-r="'+esc(r.id)+'" aria-pressed="'+!!get(ps[0],ui.day).done[r.id]+'"><span class="box">'+TICK+'</span>'+lab+'</button>')
      +'<button class="more" data-act="hist" data-r="'+esc(r.id)+'" aria-label="'+esc(r.name)+', all 75 days">›</button></li>'}
  return h+'</ul></section>';
}
function tiles(){
  const ps=people(),t=(b,s,c)=>'<div class="'+(c||"")+'"><b>'+b+'</b><span>'+s+'</span></div>';
  const perfect=w=>d=>frac(w,d)>=1;
  if(ps.length>1){const b=streaks(d=>WHO.every(w=>perfect(w)(d)));
    return '<section class="tiles" aria-label="Streaks">'+t(plural(b.now,"day"),"streak together")+t(b.hit,"perfect days together")+WHO.map(w=>t(plural(streaks(perfect(w)).now,"day"),NAME[w]+"'s streak",CLS[w])).join("")+'</section>'}
  const w=ps[0],s=streaks(perfect(w));let d=0,all=0;
  for(let i=1;i<=elapsed();i++){const x=dateOf(i),r=rulesFor(w,x);all+=r.length;d+=r.filter(q=>get(w,x).done[q.id]).length}
  return '<section class="tiles '+CLS[w]+'" aria-label="Streaks">'+t(plural(s.now,"day"),"current streak")+t(plural(s.best,"day"),"best streak")+t(s.hit,"perfect days")+t(d,"of "+all+" checks so far")+'</section>';
}
function weighCard(full){
  const me=S.me,you=WHO.find(w=>w!==me),mine=people().includes(me),last=w=>{const k=wdates(w);return k[k.length-1]};
  const row=w=>{const l=last(w),n=wnow(w),due=!l||diff(l,today())>=7;return '<div class="'+CLS[w]+'"><b>'+(n===0?"0 lb lost":signed(n))+'</b><span>'+(ui.view==="both"?NAME[w]+", ":"")+(l?"last weighed in "+(l===today()?"today":short(l)):"no weigh-in yet")+(due&&l?". Time for this week's.":"")+'</span></div>'};
  return '<section class="card"><header><h2>Weigh-in</h2>'+(full?"":'<button class="link" data-act="hist" data-r="weight">See the graph</button>')+'</header><div class="tiles wt">'+people().map(row).join("")+'</div>'
   +(mine?'<form class="weighform"><div class="two" style="margin-top:12px"><label class="f">'+(ui.view==="both"?NAME[me]+"'s weight":"My weight")+(ui.day===today()||full?" today":" on "+short(ui.day))+', in pounds<input type="number" name="lb" inputmode="decimal" min="50" max="700" step="0.1" required autocomplete="off"></label><button class="btn">Save</button></div></form><p class="soft small" style="margin-top:8px">Your weight stays hidden. '+NAME[you]+' only sees pounds up or down since your first weigh-in. Log it as often as you like, at least once a week.</p>'
     :'<p class="soft small" style="margin-top:8px">'+NAME[ui.view]+'\'s actual weight is hidden. You only see the change.</p>')+'</section>';
}
const inp=(w,k,type,ph,date)=>'data-k="'+w+"|"+(date||ui.day)+"|"+k+'" '+(type==="area"?"":'type="'+type+'" ')+(type==="number"?'inputmode="decimal" min="0" ':"")+'placeholder="'+(ph||"")+'"';
function askScreen(){
  const y=add(ui.day,-1),isT=ui.day===today();if(numOf(y)<1)return ""; // nothing to ask about on day 1
  return '<section class="ask"><h2>'+(isT?"How much screen time yesterday?":"Screen time for "+short(y))+'</h2><p class="small">'+(isT?"Check your phone for "+short(y)+" and add it here.":"Logged the day after.")+'</p>'
   +people().map(w=>'<div class="hm">'+(ui.view==="both"?"<strong>"+NAME[w]+"</strong>":"")+'<input '+inp(w,"screen",'number',"0",y)+' data-p="h" max="24" aria-label="'+NAME[w]+' hours"> hr <input '+inp(w,"screen",'number',"0",y)+' data-p="m" max="59" aria-label="'+NAME[w]+' minutes"> min</div>').join("")
   +'<div class="btns"><button class="link" data-act="hist" data-r="screen">See the graph</button></div></section>';
}
function waterCards(){
  return S.ch.rules.filter(r=>r.kind==="count"&&people().some(w=>rulesFor(w,ui.day).includes(r))).map(r=>'<section class="card"><header><h2>'+(r.id==="water"?"Water":esc(r.name))+'</h2><button class="link" data-act="hist" data-r="'+esc(r.id)+'">All 75 days</button></header>'
   +people().filter(w=>rulesFor(w,ui.day).includes(r)).map(w=>'<div class="'+CLS[w]+'"><div class="who"><span>'+(ui.view==="both"?NAME[w]:"")+'</span><span>'+(get(w,ui.day).amt[r.id]||0)+" of "+r.goal+" "+esc(r.unit)+'</span></div>'+counter(r,w)+'</div>').join("")+'</section>').join("");
}
function felt(w){
  const f=get(w,ui.day).f,sc=(k,n)=>'<div class="scale"><span>'+n+'</span><div>'+[1,2,3,4,5].map(i=>'<button class="dot" data-act="felt" data-w="'+w+'" data-f="'+k+'" data-v="'+i+'" aria-pressed="'+(+f[k]>=i)+'" aria-label="'+n+" "+i+' of 5"></button>').join("")+'</div></div>';
  return sc("energy","Energy")+sc("mood","Mood")+'<div class="scale"><span>Hours slept last night</span><input style="width:88px" '+inp(w,"sleep","number","0")+' step="0.25" max="24" aria-label="Hours slept last night"></div>';
}
function photoCard(){
  const ps=Object.values(S.photos).filter(p=>p.date===ui.day&&people().includes(p.who));
  return '<section class="card"><header><h2>Photo</h2><button class="link" data-act="tab" data-t="photos">All photos</button></header>'
   +(ps.length?'<div class="chips" style="margin-bottom:12px">'+ps.map(p=>'<img class="thumb" src="'+esc(p.src)+'" alt="'+esc(p.cap||NAME[p.who]+"'s photo")+'">').join("")+'</div>':'<p class="soft small">Optional. Add one whenever you feel like it.</p>')
   +'<div class="btns">'+people().map(w=>'<button class="btn alt" data-act="photo" data-w="'+w+'">Add '+(ui.view==="both"?"for "+NAME[w]:"a photo")+'</button>').join("")+'</div></section>';
}
function minutesNote(w){ // one of the pair needs 45 minutes, the other at least 30
  const p=rulesFor(w,ui.day).filter(r=>r.kind==="move"&&startCrit(w,r.id)&&crit(w,r.id)===startCrit(w,r.id));if(p.length!==2)return ""; // only while the 45/30 plan is unchanged
  const f=get(w,ui.day).f,m=p.map(r=>{const k=w+"|"+ui.day+"|m_"+r.id;return num(k in pending?pending[k]:f["m_"+r.id])}),set=m.filter(v=>v!=null),hi=Math.max(...set),lo=Math.min(...set);
  const t=!set.length?"One needs 45 minutes, the other at least 30.":set.length===1?(hi>=45?"That's your 45. The other needs at least 30.":hi>=30?"That covers the 30. The other needs 45.":"That one is under 30 minutes."):lo<30?"One of these is under 30 minutes.":hi<45?"One of these still needs to reach 45 minutes.":"Both workouts hit their minutes.";
  return t;
}
function personal(w){
  const moves=rulesFor(w,ui.day).filter(r=>r.kind==="move");
  return {left:(moves.length?'<section class="card"><header><h2>Movement</h2></header>'+moves.map(r=>'<div class="two"><label class="f">'+esc(r.name)+'<input '+inp(w,"a_"+r.id,"text","What did you do?")+'></label><label class="f">Minutes<input '+inp(w,"m_"+r.id,"number","0")+'></label></div>').join("")+'<p class="small soft" role="status" data-mins="'+w+'" style="margin-top:12px"></p></section>':"")
    +'<section class="card '+CLS[w]+'"><header><h2>How today felt</h2></header>'+felt(w)+'</section>',
   right:'<section class="card"><header><h2>Meals</h2><button class="link" data-act="tab" data-t="goals">See my diet</button></header>'+["Breakfast","Lunch","Dinner","Snacks"].map(m=>'<label class="f">'+m+'<textarea rows="2" '+inp(w,m.toLowerCase(),"area")+'></textarea></label>').join("")+'</section>'
    +'<section class="card"><header><h2>Book</h2><button class="link" data-act="tab" data-t="books">Books to read</button></header><div class="two"><label class="f">Title<input '+inp(w,"book","text","Optional")+'></label><label class="f">Pages<input '+inp(w,"pages","number","0")+'></label></div></section>'
    +'<section class="card"><header><h2>Today\'s win</h2></header><textarea rows="3" aria-label="Today\'s win" '+inp(w,"note","area","What went well, or what you learned")+'></textarea></section>'};
}
function glance(w){
  const f=get(w,ui.day).f,L=[];
  for(const r of rulesFor(w,ui.day))if(r.kind==="move"&&(f["a_"+r.id]||f["m_"+r.id]))L.push([r.name,[f["a_"+r.id],f["m_"+r.id]?f["m_"+r.id]+" min":""].filter(Boolean).join(", ")]);
  for(const m of ["breakfast","lunch","dinner","snacks"])if(f[m])L.push([m[0].toUpperCase()+m.slice(1),f[m]]);
  if(f.book)L.push(["Book",f.book+(f.pages?", "+f.pages+" pages":"")]); if(f.note)L.push(["Today's win",f.note]);
  return '<section class="card '+CLS[w]+'"><header><h2 style="color:var(--me)">'+NAME[w]+'</h2><button class="link" data-act="view" data-v="'+w+'">Open full page</button></header>'+felt(w)+(L.length?L.map(x=>'<div class="rowline"><div><span class="soft small">'+esc(x[0])+'</span><br>'+esc(x[1])+'</div></div>').join(""):'<p class="soft small">No workouts, meals or notes added yet.</p>')+'</section>';
}

/* ---------- pages ---------- */
function pToday(){
  const n=numOf(ui.day),t=today();
  if(numOf(t)<1)return '<h1 style="font-size:44px;margin:20px 0 10px">'+plural(diff(t,S.ch.start),"day")+' to go</h1><p>You start on '+fmt(S.ch.start)+'. You can change that, and your rules, on the Rules page.</p>';
  let h='<div class="dayhead"><div><h1>Day '+n+' <span>of 75</span></h1><p class="soft">'+fmt(ui.day)+(numOf(t)>TOTAL?". Challenge complete.":"")+'</p></div><div class="nav"><button data-act="go" data-d="'+add(ui.day,-1)+'" aria-label="Previous day"'+(n<=1?" disabled":"")+'>‹</button><button data-act="go" data-d="'+add(ui.day,1)+'" aria-label="Next day"'+(ui.day>=t||n>=TOTAL?" disabled":"")+'>›</button></div></div>';
  h+=quilt(frac)+key();
  if(ui.view==="both")return h+'<div class="grid home">'+askScreen()+tiles()+'<div class="grid day"><div class="stack">'+checklist()+weighCard()+photoCard()+'</div><div class="stack">'+waterCards()+'</div></div><div class="grid day">'+WHO.map(glance).join("")+'</div></div>';
  const p=personal(ui.view);
  return h+'<div class="grid home">'+askScreen()+tiles()+'<div class="grid day"><div class="stack">'+checklist()+waterCards()+weighCard()+p.left+'</div><div class="stack">'+p.right+photoCard()+'</div></div></div>';
}
const back='<button class="link" data-act="back" style="min-height:44px">‹ Back</button>';
function pHist(){
  if(ui.hist==="weight"){
    const k=Object.keys(S.myw).sort().reverse(),mine=people().includes(S.me);
    return back+'<h1 style="font-size:40px;margin:4px 0 14px">Weigh-ins</h1><div class="grid">'+weighCard(true)+'<section class="card">'+lanes(["weight"],220)+'</section>'
     +(mine&&k.length?'<section class="card"><header><h2>My log</h2><button class="link" data-act="showw" aria-pressed="'+!!ui.showw+'">'+(ui.showw?"Hide my weights":"Show my weights")+'</button></header>'+k.map(d=>'<div class="rowline"><div>'+fmt(d)+'<br><span class="soft small">'+signed(wlog(S.me)[d]||0)+(ui.showw?", "+S.myw[d]+" lb":"")+'</span></div><button class="link" data-act="delw" data-id="'+d+'">'+(ui.sure===d?"Tap again":"Delete")+'</button></div>').join("")+'</section>':"")+'</div>';
  }
  if(ui.hist==="screen"){
    const last=Math.min(TOTAL,elapsed()),avg=(w,a,b)=>{const v=[];for(let i=Math.max(1,a);i<=b;i++){const x=num(get(w,dateOf(i)).f.screen);if(x!=null)v.push(x)}return v.length?Math.round(v.reduce((p,c)=>p+c,0)/v.length):null};
    return back+'<h1 style="font-size:40px;margin:4px 0 14px">Screen time</h1><div class="grid"><section class="tiles">'+people().map(w=>'<div class="'+CLS[w]+'"><b>'+hm(avg(w,last-7,last-1))+'</b><span>'+NAME[w]+', average over the last 7 days</span></div><div class="'+CLS[w]+'"><b>'+hm(avg(w,1,7))+'</b><span>'+NAME[w]+', average over the first 7</span></div>').join("")+'</section><section class="card">'+lanes(["screen"],220)+'</section>'+dataTable(["screen"])+'</div>';
  }
  const r=S.ch.rules.find(x=>x.id===ui.hist);if(!r){ui.hist=null;return pToday()}
  const ps=people().filter(w=>r.who==="both"||r.who===w);
  let h=back+'<h1 style="font-size:36px;margin:4px 0 14px">'+esc(r.name)+'</h1><div class="grid"><section class="tiles">'+ps.map(w=>{const s=streaks(ruleOn(w,r.id));return '<div class="'+CLS[w]+'"><b>'+plural(s.now,"day")+'</b><span>'+NAME[w]+"'s streak</span></div><div class=\""+CLS[w]+'"><b>'+s.hit+" of "+elapsed()+'</b><span>'+NAME[w]+', days done</span></div>'}).join("")+'</section>';
  if(!ps.length)h+='<p>This rule is just for '+NAME[r.who]+'.</p>';
  else if(r.kind==="count"){const {n,s}=steps(r);h+='<section class="card"><p class="soft small" style="margin-bottom:10px">'+(Math.round(s*10)/10)+" "+esc(r.unit)+' per dot. Tap a day to open it.</p><div class="hist">';
    for(let i=1;i<=TOTAL;i++){const d=dateOf(i);h+='<button data-act="go" data-d="'+d+'"'+(d>today()?" disabled":"")+' aria-label="Day '+i+": "+ps.map(w=>NAME[w]+" "+(get(w,d).amt[r.id]||0)+" "+esc(r.unit)).join(", ")+'"><span>'+i+'</span><span>'+ps.map(w=>{const v=get(w,d).amt[r.id]||0;let m='<span class="mini '+CLS[w]+'">';for(let k=1;k<=n;k++)m+='<i'+(v>=s*k-.001?' class="on"':"")+'></i>';return m+'</span>'}).join("")+'</span></button>'}
    h+='</div></section>'}
  else h+='<section>'+quilt((w,d)=>get(w,d).done[r.id]?1:0,true)+'<p class="soft small" style="margin-top:8px">Tap a day to open it.</p></section>';
  return h+'</div>';
}
/* charts: every row shares the same days, so you can read straight down */
function lanes(ids,H){
  const W=Math.min(1040,innerWidth)-64,L=30,R=8,N=Math.max(14,elapsed()),lo=1,x=i=>L+(i-lo)*(W-L-R)/(N-lo);
  return '<div class="lanes" data-n="'+N+'" data-lo="'+lo+'">'+ids.map((id,q)=>{const m=METRIC[id],last=q===ids.length-1,h=H+(last?20:0);
    const ser=people().map(w=>{const p=[];for(let i=lo;i<=Math.min(N,elapsed());i++){const v=m.g(w,dateOf(i));p.push(v)}return {w,p}});
    const top=m.max||Math.max(1,id==="water"?(S.ch.rules.find(r=>r.id==="water")||{goal:0}).goal:0,Math.ceil(Math.max(0,...ser.flatMap(s=>s.p.map(v=>v||0))))),bot=m.signed?Math.min(0,Math.floor(Math.min(0,...ser.flatMap(s=>s.p.map(v=>v||0))))):0,y=v=>8+(1-(v-bot)/(top-bot))*(H-16);
    let g='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(0)+'" y2="'+y(0)+'" stroke="#D9B3BC"/><line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(top)+'" y2="'+y(top)+'" stroke="#F1DDE1"/><text x="0" y="'+(y(top)+4)+'">'+top+'</text><text x="0" y="'+(y(0)+4)+'">'+(bot&&y(0)-y(top)<14?"":"0")+'</text>'+(bot?'<text x="0" y="'+(y(bot)+4)+'">'+bot+'</text>':"");
    for(const s of ser){let d="",pen=0;s.p.forEach((v,i)=>{if(v==null){if(!m.signed)pen=0;return}d+=(pen?"L":"M")+x(i+lo).toFixed(1)+" "+y(v).toFixed(1);pen=1});
      g+='<path d="'+d+'" fill="none" stroke="'+HEX[s.w]+'" stroke-width="2" stroke-linejoin="round"/>';
      s.p.forEach((v,i)=>{if(v!=null&&(m.signed||s.p[i-1]==null&&s.p[i+1]==null||N<=16))g+='<circle cx="'+x(i+lo).toFixed(1)+'" cy="'+y(v).toFixed(1)+'" r="4" fill="'+HEX[s.w]+'" stroke="#fff" stroke-width="1.5"/>'})}
    if(last)for(const i of [...new Set([lo,Math.round((lo+N)/2),N])])g+='<text text-anchor="'+(i===lo?"start":i===N?"end":"middle")+'" x="'+x(i)+'" y="'+(H+14)+'">'+(i?"Day "+i:"Start")+'</text>';
    return '<div class="lane"><div class="lanehead"><span>'+m.n+'</span><span class="read" data-m="'+id+'"></span></div><svg viewBox="0 0 '+W+" "+h+'" height="'+h+'" role="img" aria-label="'+m.n+' by day" data-l="'+L+'" data-r="'+R+'" data-w="'+W+'">'+g+'<line class="cross" y1="0" y2="'+H+'" stroke="#3B0D1C" stroke-width="1" visibility="hidden"/></svg></div>'}).join("")+'</div>';
}
function dataTable(ids){
  let h='<details class="card"><summary>See the numbers</summary><div class="tablewrap"><table><tr><th>Day</th>'+ids.map(m=>people().map(w=>'<th>'+METRIC[m].n+(ui.view==="both"?" ("+NAME[w]+")":"")+'</th>').join("")).join("")+'</tr>';
  for(let i=elapsed();i>=1;i--)h+='<tr><td>'+i+", "+short(dateOf(i))+'</td>'+ids.map(m=>people().map(w=>{const v=METRIC[m].g(w,dateOf(i));return '<td>'+(v==null?"":v+METRIC[m].u)+'</td>'}).join("")).join("")+'</tr>';
  return h+'</table></div></details>';
}
function pairs(w,a,b){const o=[];for(let i=1;i<=elapsed();i++){const d=dateOf(i),x=METRIC[a].g(w,d),y=METRIC[b].g(w,d);if(x!=null&&y!=null&&!(d===today()&&(a==="done"||b==="done"||a==="water"||b==="water")))o.push([x,y,i])}return o}
function corr(p){const n=p.length;if(n<3)return 0;const mx=p.reduce((s,v)=>s+v[0],0)/n,my=p.reduce((s,v)=>s+v[1],0)/n;let a=0,b=0,c=0;for(const v of p){a+=(v[0]-mx)*(v[1]-my);b+=(v[0]-mx)**2;c+=(v[1]-my)**2}return b&&c?a/Math.sqrt(b*c):0}
const NEED=14, one=v=>Math.round(v*10)/10;
function findings(){
  const out=[];let most=0;
  for(const w of people())for(const a of ["prev","sleep","move","water","screen"])for(const b of ["energy","mood","sleep","done"]){
    if(a===b||a==="screen"&&b==="sleep"||a==="water"&&b==="done"||a==="move"&&b==="done")continue;const p=pairs(w,a,b);most=Math.max(most,p.length);if(p.length<NEED)continue;
    const r=corr(p);if(Math.abs(r)<.5)continue;
    const xs=p.map(v=>v[0]).sort((m,n)=>m-n),mid=xs[Math.floor(xs.length/2)],hi=p.filter(v=>v[0]>=mid),lo=p.filter(v=>v[0]<mid);if(hi.length<4||lo.length<4)continue;
    const av=q=>one(q.reduce((s,v)=>s+v[1],0)/q.length);out.push({w,a,b,r,mid,hi:av(hi),lo:av(lo),n:p.length})}
  out.sort((m,n)=>Math.abs(n.r)-Math.abs(m.r));
  if(!out.length)return '<p class="soft">'+(most<NEED?"Patterns need about two weeks of logs to mean anything. You have "+plural(most,"day")+" with enough filled in so far.":"Nothing is clearly moving together yet. That's a normal result.")+'</p>';
  return out.slice(0,4).map(f=>'<div class="find '+CLS[f.w]+'"><p><i></i><strong>'+NAME[f.w]+": "+METRIC[f.a].n.toLowerCase()+" and "+METRIC[f.b].n.toLowerCase()+'</strong></p><p>At '+f.mid+METRIC[f.a].u+' or more, '+METRIC[f.b].n.toLowerCase()+' averaged '+f.hi+METRIC[f.b].u+'. Below that, it averaged '+f.lo+METRIC[f.b].u+'.</p><p class="soft small">From '+f.n+' days</p></div>').join("")+'<p class="soft small">These are patterns, not proof that one causes the other.</p>';
}
function scatter(){
  const W=Math.min(620,innerWidth-64),H=260,L=34,B=34,a=METRIC[ui.x],b=METRIC[ui.y],ps=people().map(w=>({w,p:pairs(w,ui.x,ui.y)})),all=ps.flatMap(s=>s.p);
  const opt=(k,lab)=>'<label class="f" style="margin:0">'+lab+'<select data-sel="'+k+'">'+Object.keys(METRIC).map(m=>'<option value="'+m+'"'+(ui[k]===m?" selected":"")+'>'+METRIC[m].n+'</option>').join("")+'</select></label>';
  let h='<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px">'+opt("x","Compare")+opt("y","With")+'</div>';
  if(all.length<3)return h+'<p class="soft">Log both of these on at least three days and the dots will show up here.</p>';
  const rg=(i,m)=>{const v=all.map(p=>p[i]),lo=Math.min(...v),hi=Math.max(...v);return m.max===5?[.5,5.5]:[Math.max(0,Math.floor(lo-(hi-lo)*.08)),Math.ceil(hi+(hi-lo)*.08)||1]},X=rg(0,a),Y=rg(1,b);
  const x=v=>L+(v-X[0])/(X[1]-X[0]||1)*(W-L-8),y=v=>H-B-(v-Y[0])/(Y[1]-Y[0]||1)*(H-B-10);
  h+='<svg viewBox="0 0 '+W+" "+H+'" style="display:block;width:100%;max-width:'+W+'px" role="img" aria-label="'+a.n+" compared with "+b.n+'"><line x1="'+L+'" y1="'+(H-B)+'" x2="'+(W-8)+'" y2="'+(H-B)+'" stroke="#D9B3BC"/><line x1="'+L+'" y1="10" x2="'+L+'" y2="'+(H-B)+'" stroke="#D9B3BC"/>'
   +'<text x="'+L+'" y="'+(H-B+15)+'">'+Math.ceil(X[0])+'</text><text text-anchor="end" x="'+(W-8)+'" y="'+(H-B+15)+'">'+Math.floor(X[1])+'</text><text text-anchor="middle" x="'+((W+L)/2)+'" y="'+(H-6)+'">'+a.n+'</text><text x="0" y="18">'+Math.floor(Y[1])+'</text><text x="0" y="'+(H-B)+'">'+Math.ceil(Y[0])+'</text>'
   +ps.map((s,k)=>{const g={};s.p.forEach(p=>{const q=p[0]+"|"+p[1];(g[q]=g[q]||[]).push(p)});const off=ps.length>1?(k?5:-5):0;
     return Object.values(g).map(q=>'<circle cx="'+(x(q[0][0])+off).toFixed(1)+'" cy="'+y(q[0][1]).toFixed(1)+'" r="'+Math.min(12,4+1.6*Math.sqrt(q.length)).toFixed(1)+'" fill="'+HEX[s.w]+'" fill-opacity=".8" stroke="#fff" stroke-width="1.5"><title>'+NAME[s.w]+": "+q[0][0]+a.u+", "+q[0][1]+b.u+" ("+plural(q.length,"day")+')</title></circle>').join("")}).join("")+'</svg><p class="soft small" style="margin-bottom:6px">Up the side: '+b.n.toLowerCase()+'. Bigger dots are more days in the same spot.</p>';
  return h+ps.map(s=>{const r=corr(s.p);return '<p class="find '+CLS[s.w]+'"><i></i>'+NAME[s.w]+": "+(ui.x===ui.y?"pick two different things to compare.":s.p.length<NEED?"too early to call, "+plural(s.p.length,"day")+" so far.":Math.abs(r)<.3?"no clear link.":(Math.abs(r)<.5?"a slight link. ":"a clear link. ")+(r>0?"When one goes up, the other tends to go up.":"When one goes up, the other tends to go down."))+'</p>'}).join("");
}
const ALL=["done","water","move","sleep","energy","mood","screen","weight"];
function pSummary(){
  return '<h1 style="font-size:44px;margin:8px 0 14px">Summary</h1><div class="grid">'+tiles()
   +'<section class="card"><header><h2>Everything, day by day</h2></header><p class="soft small" style="margin-bottom:10px">Drag across to pick a day, then read straight down.'+' <strong id="scrubday"></strong></p>'+(ui.view==="both"?'<div class="key" style="margin:0 0 8px">'+WHO.map(w=>'<span class="'+CLS[w]+'"><i></i>'+NAME[w]+'</span>').join("")+'</div>':"")+lanes(ALL,64)+'</section>'
   +'<div class="grid day"><section class="card"><header><h2>What moves together</h2></header>'+findings()+'</section><section class="card"><header><h2>Compare any two</h2></header>'+scatter()+'</section></div>'
   +'<section class="card"><header><h2>By rule</h2></header>'+S.ch.rules.filter(r=>!r.until&&people().some(w=>r.who==="both"||r.who===w)).map(r=>'<div class="rowline"><div>'+esc(r.name)+'<br><span class="soft small">'+people().filter(w=>r.who==="both"||r.who===w).map(w=>{const s=streaks(ruleOn(w,r.id));return NAME[w]+" "+s.hit+" of "+elapsed()+", streak "+s.now}).join("<br>")+'</span></div><button class="link" data-act="hist" data-r="'+esc(r.id)+'">All 75 days</button></div>').join("")
   +'<div class="rowline"><div>Screen time</div><button class="link" data-act="hist" data-r="screen">See the graph</button></div></section>'+dataTable(ALL)+'</div>';
}
function pPhotos(){
  const ps=Object.values(S.photos).filter(p=>people().includes(p.who)).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.at-b.at),n=d=>numOf(d)>0?"Day "+numOf(d):"Before day 1";
  const fig=(p,del)=>'<figure class="'+CLS[p.who]+'"><img loading="lazy" src="'+esc(p.src)+'" alt="'+esc(p.cap||NAME[p.who]+", "+n(p.date))+'"><figcaption><strong>'+(p.kind==="inspo"?"Inspo":n(p.date))+'</strong>, '+NAME[p.who]+(p.cap?'<br>'+esc(p.cap):"")+(del?'<br><button data-act="delphoto" data-id="'+esc(p.id)+'">'+(ui.sure===p.id?"Tap again to delete":"Delete")+'</button>':"")+'</figcaption></figure>';
  let h='<h1 style="font-size:44px;margin:8px 0 6px">Photos</h1><p class="soft" style="margin-bottom:14px">No pressure to post daily. Add progress shots, or anything that keeps you going.</p><div class="grid"><section class="card"><div class="chips">'+[["progress","Progress photo"],["inspo","Inspo"]].map(k=>'<button data-act="kind" data-v="'+k[0]+'" aria-pressed="'+(ui.pend.kind===k[0])+'">'+k[1]+'</button>').join("")+'</div><label class="f">Caption<input type="text" id="cap" maxlength="140" placeholder="Optional"></label><div class="btns">'+people().map(w=>'<button class="btn" data-act="photo" data-w="'+w+'">Choose a photo'+(ui.view==="both"?" for "+NAME[w]:"")+'</button>').join("")+'</div></section>';
  for(const w of people()){const g=ps.filter(p=>p.who===w&&p.kind!=="inspo");if(g.length>1){const a=g[0],b=g[g.length-1];h+='<section class="card '+CLS[w]+'"><header><h2>'+NAME[w]+', then and now</h2><span class="small">'+plural(diff(a.date,b.date),"day")+' apart</span></header><div class="photos pair">'+fig(a)+fig(b)+'</div></section>'}}
  if(ps.length){const v=ps.filter(p=>ui.filter==="all"||(p.kind||"progress")===ui.filter).reverse();h+='<div class="chips">'+[["all","All"],["progress","Progress"],["inspo","Inspo"]].map(k=>'<button data-act="filter" data-v="'+k[0]+'" aria-pressed="'+(ui.filter===k[0])+'">'+k[1]+'</button>').join("")+'</div><section class="photos">'+v.map(p=>fig(p,true)).join("")+'</section>'+(v.length?"":'<p class="soft">Nothing here yet.</p>')}
  else h+='<p class="soft">Your first photo will show up here. Once there are two progress photos, you\'ll see them side by side.</p>';
  return h+'</div>';
}
function pGoals(){
  const both=ui.view==="both",gs=Object.values(S.goals).sort((a,b)=>a.done-b.done||a.at-b.at);
  const list=(w,t)=>'<section class="card '+(CLS[w]||"")+'"><header><h2>'+t+'</h2></header>'+(gs.filter(g=>g.who===w).map(g=>'<div class="rowline"><button class="tick" style="color:'+(HEX[w]||"var(--ink)")+';'+(w==="both"?"--me:var(--ink)":"")+'" data-act="goaldone" data-id="'+esc(g.id)+'" aria-pressed="'+!!g.done+'" aria-label="Reached: '+esc(g.text)+'"><span class="box">'+TICK+'</span></button><div>'+esc(g.text)+'</div><button class="link" data-act="delgoal" data-id="'+esc(g.id)+'">'+(ui.sure===g.id?"Tap again":"Remove")+'</button></div>').join("")||'<p class="soft small">Nothing here yet.</p>')
    +'<form class="goalform" data-w="'+w+'"><div class="two" style="margin-top:12px"><input type="text" name="goal_'+w+'" required maxlength="200" aria-label="New goal" placeholder="Add a goal"><button class="btn">Add</button></div></form></section>';
  const diet=w=>'<section class="card '+CLS[w]+'"><header><h2>'+(both?NAME[w]+"'s diet":"My diet")+'</h2></header>'+[["diet","The plan","Write out what you're following"],["yes","What I'm eating","Go-to meals, snacks and staples"],["no","Off limits","What counts as a cheat meal for you"],["gray","Judgment calls","Eating out, dessert, sauces, mocktails"]].map(x=>'<label class="f">'+x[1]+'<textarea rows="3" '+inp(w,x[0],"area",x[2],"plan")+'></textarea></label>').join("")+'</section>';
  const counts=w=>'<section class="card '+CLS[w]+'"><header><h2>'+(both?"What counts for "+NAME[w]:"What counts for me")+'</h2></header><p class="soft small" style="margin-bottom:12px">This shows under each rule on the checklist, in '+(both?NAME[w]+"'s":"your")+' color.</p>'+rulesFor(w,today()).map(q=>'<label class="f">'+esc(q.name)+'<textarea rows="2" maxlength="160" '+inp(w,"c_"+q.id,"area","Optional","plan")+'></textarea></label>').join("")+'</section>';
  const why=w=>'<section class="card '+CLS[w]+'"><header><h2>'+(both?NAME[w]+"'s why":"Why I'm doing this")+'</h2></header><textarea rows="3" aria-label="'+NAME[w]+'\'s why" '+inp(w,"why","area","Something to read on a hard day","plan")+'></textarea></section>';
  const h='<h1 style="font-size:44px;margin:8px 0 14px">Goals</h1><div class="grid">';
  if(both)return h+list("both","Goals we share")+'<div class="grid day">'+WHO.map(w=>'<div class="stack">'+list(w,NAME[w]+"'s goals")+counts(w)+why(w)+diet(w)+'</div>').join("")+'</div></div>';
  const w=ui.view;return h+'<div class="grid day"><div class="stack">'+list(w,"My goals")+counts(w)+list("both","Goals we share")+why(w)+'</div><div class="stack">'+diet(w)+'</div></div></div>';
}
function pBooks(){
  const b=Object.values(S.books).sort((x,y)=>y.at-x.at),li=k=>'<div class="rowline '+CLS[k.by]+'"><button class="tick" style="color:var(--me)" data-act="bookdone" data-id="'+esc(k.id)+'" aria-pressed="'+!!k.done+'" aria-label="Finished '+esc(k.title)+'"><span class="box">'+TICK+'</span></button><div><strong>'+esc(k.title)+'</strong><br><span class="soft small">'+esc(k.author?k.author+", added by ":"Added by ")+NAME[k.by]+'</span></div><button class="link" data-act="delbook" data-id="'+esc(k.id)+'">'+(ui.sure===k.id?"Tap again":"Remove")+'</button></div>';
  const next=b.filter(x=>!x.done),fin=b.filter(x=>x.done);
  return '<h1 style="font-size:44px;margin:8px 0 14px">Books</h1><div class="grid"><form class="card" id="bookform"><label class="f">Title<input type="text" name="title" required maxlength="160"></label><label class="f">Author<input type="text" name="author" maxlength="120" placeholder="Optional"></label><div class="btns"><button class="btn">Add book</button></div></form><div class="grid day"><section class="card"><header><h2>Want to read</h2></header>'+(next.map(li).join("")||'<p class="soft">Add a book either of you wants to read.</p>')+'</section><section class="card"><header><h2>Finished</h2></header>'+(fin.map(li).join("")||'<p class="soft">Check a book off and it moves here.</p>')+'</section></div></div>';
}
function ruleForm(r){
  const k=r.kind||"check",o=(v,t,c)=>'<option value="'+v+'"'+(c===v?" selected":"")+'>'+t+'</option>';
  return '<form class="ruleform" data-id="'+esc(r.id||"")+'"><label class="f">Rule<input type="text" name="name" required maxlength="80" value="'+esc(r.name)+'"></label><label class="f">Details<input type="text" name="detail" maxlength="140" placeholder="Optional, like what counts" value="'+esc(r.detail)+'"></label><label class="f">Who it\'s for<select name="who">'+o("both","Both of us",r.who)+o("julia","Just Julia",r.who)+o("luke","Just Luke",r.who)+'</select></label><label class="f">How to track it<select name="kind">'+o("check","Check it off",k)+o("move","Workout, with activity and minutes",k)+o("count","Count up to a goal",k)+'</select></label>'
   +'<div class="countf"'+(k==="count"?"":" hidden")+'><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px"><label class="f" style="margin:0">Goal<input type="number" name="goal" min="1" step="any" value="'+(r.goal||10)+'"></label><label class="f" style="margin:0">Each tap<input type="number" name="step" min="0.1" step="any" value="'+(r.step||1)+'"></label><label class="f" style="margin:0">Unit<input type="text" name="unit" maxlength="12" value="'+esc(r.unit||"")+'"></label></div></div>'
   +'<div class="btns"><button class="btn">Save rule</button><button type="button" class="btn alt" data-act="canceledit">Cancel</button>'+(r.id?'<button type="button" class="link" data-act="delrule" data-id="'+esc(r.id)+'">'+(ui.sure===r.id?"Tap again to remove":"Remove rule")+'</button>':"")+'</div></form>';
}
function pRules(){
  const t=today();
  return '<h1 style="font-size:44px;margin:8px 0 6px">Our rules</h1><p class="soft" style="margin-bottom:14px">Changes show up for both of you. A rule you add or remove only counts from today on. Miss one and your streak goes to zero, but the 75 days keep going.</p><div class="grid"><section class="card">'
   +S.ch.rules.filter(r=>!r.until||r.until>=t).map(r=>'<div class="rowline">'+(ui.edit===r.id?'<div>'+ruleForm(r)+'</div>':'<div><strong>'+esc(r.name)+'</strong><br><span class="soft small">'+(r.who==="both"?"Both of you":"Just "+NAME[r.who])+(r.kind==="count"?", "+r.goal+" "+esc(r.unit):"")+(r.detail?"<br>"+esc(r.detail):"")+'</span>'+critLines(r,WHO)+'</div><button class="link" data-act="edit" data-id="'+esc(r.id)+'">Edit</button>')+'</div>').join("")
   +(ui.edit==="new"?'<div class="rowline"><div>'+ruleForm({who:"both"})+'</div></div>':'<div class="btns"><button class="btn" data-act="edit" data-id="new">Add a rule</button></div>')
   +'</section><section class="card"><label class="f">Day 1<input type="date" id="start" value="'+S.ch.start+'"></label><p class="soft small" style="margin-top:8px">Day 75 is '+fmt(dateOf(TOTAL))+'.</p></section>'+(DEMO?"":'<div><button class="link" data-act="out">Sign out</button></div>')+'</div>';
}
/* ---------- shell ---------- */
const ICON={today:'<path d="M4 4h16v16H4zM4 20L20 4"/>',summary:'<path d="M4 19l5-7 4 4 7-10"/>',photos:'<path d="M4 7h4l2-3h4l2 3h4v12H4z"/><circle cx="12" cy="13" r="3.5"/>',goals:'<path d="M5 21V4h13l-3 4.5 3 4.5H5"/>',books:'<path d="M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2 2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14"/>',rules:'<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'};
function auth(){
  let q='<div class="quilt" aria-hidden="true">';for(let n=1;n<=30;n++)q+='<span class="patch">'+patch(n,[{c:HEX.julia,v:n<24?1:0},{c:HEX.luke,v:n<22?1:0}],{})+'</span>';q+='</div>';
  if(ui.auth==="loading")return '<div class="loading"><p>Loading your 75 days</p>'+(ui.slow?'<p style="margin:10px 0 16px">This is taking longer than usual.</p><button class="btn" data-act="reload">Reload</button>':"")+'</div>';
  if(ui.auth==="blocked")return '<div class="auth">'+q+'<h1>No access</h1><p>This account isn\'t on the list. If this is you or Luke, check that both user IDs are pasted into the Firebase rules, then publish them and reload.</p><div class="btns"><button class="btn" data-act="out">Sign out</button></div></div>';
  if(ui.auth==="pick")return '<div class="auth">'+q+'<h1>Who are you?</h1><p>This sets which page opens first.</p><div class="btns">'+WHO.map(w=>'<button class="btn" style="background:'+HEX[w]+'" data-act="claim" data-w="'+w+'">I\'m '+NAME[w]+'</button>').join("")+'</div></div>';
  return '<form class="auth" id="login">'+q+'<h1>Our 75</h1><p class="soft">Just for Julia and Luke.</p><label class="f" style="margin-top:20px">Email<input type="email" name="email" autocomplete="username" required></label><label class="f">Password<input type="password" name="pw" autocomplete="current-password" required></label>'+(ui.err?'<p class="err" role="alert">'+esc(ui.err)+'</p>':"")+'<div class="btns"><button class="btn">Sign in</button><button type="button" class="link" data-act="reset">Set or reset password</button></div></form>';
}
function html(){
  if(ui.auth!=="in")return auth();
  if(!S.ch)return '<div class="loading"><p>Loading your 75 days</p>'+(ui.slow?'<p style="margin:10px 0 16px">This is taking longer than usual.</p><button class="btn" data-act="reload">Reload</button>':"")+'</div>';
  const t=today(),end=dateOf(TOTAL);
  if(!ui.day||ui.day<S.ch.start||ui.day>t)ui.day=t>end?end:t; if(ui.day>end)ui.day=end;
  if(ui.tab==="today"&&!ui.hist)store.dayPhotos(ui.day);
  const page=ui.hist?pHist():{today:pToday,summary:pSummary,photos:pPhotos,goals:pGoals,books:pBooks,rules:pRules}[ui.tab]();
  const views=ui.hist||["today","summary","photos","goals"].includes(ui.tab);
  return (DEMO?'<div class="banner"><span>'+(S.sample?"Preview with made-up sample data.":"Preview. Only saves on this device.")+'</span><button data-act="sample">'+(S.sample?"Clear sample data":"Fill with sample data")+'</button></div>':"")
   +'<nav class="tabs" aria-label="Pages">'+Object.keys(ICON).map(k=>'<button data-act="tab" data-t="'+k+'"'+(ui.tab===k?' aria-current="page"':"")+'><svg viewBox="0 0 24 24" aria-hidden="true">'+ICON[k]+'</svg>'+k[0].toUpperCase()+k.slice(1)+'</button>').join("")+'</nav>'
   +(views?'<div class="top"><div><div class="views" role="group" aria-label="Whose page">'+[["julia","Julia"],["both","Together"],["luke","Luke"]].map(v=>'<button class="'+(CLS[v[0]]||"")+'" data-act="view" data-v="'+v[0]+'" aria-pressed="'+(ui.view===v[0])+'">'+v[1]+'</button>').join("")+'</div></div></div>':"")
   +'<main class="wrap">'+page+'</main>';
}
const pending={}; // text typed but not saved yet
function syncFields(){
  const mn=$("[data-mins]");if(mn){const t=minutesNote(mn.dataset.mins);if(mn.textContent!==t)mn.textContent=t}
  document.querySelectorAll("[data-k]").forEach(e=>{if(e===document.activeElement)return;const [w,d,k]=e.dataset.k.split("|");let v=e.dataset.k in pending?pending[e.dataset.k]:get(w,d).f[k];if(v==null)v=k.startsWith("c_")?startCrit(w,k.slice(2)):"";
    if(e.dataset.p)v=v===""?"":e.dataset.p==="h"?Math.floor(v/60):v%60;if(e.value!==String(v))e.value=v});
}
function render(force){
  if(!force&&(ui.edit&&ui.tab==="rules"||ui.auth==="out"))return;
  const h=html();
  if(h!==lastHTML){
    const a=document.activeElement,sel=a&&a!==document.body&&$("#app").contains(a)?(a.dataset.k?'[data-k="'+CSS.escape(a.dataset.k)+'"]'+(a.dataset.p?'[data-p='+a.dataset.p+']':""):a.id?"#"+a.id:a.name?'[name="'+a.name+'"]':a.dataset.act?Object.keys(a.dataset).map(k=>'[data-'+k+'="'+CSS.escape(a.dataset[k])+'"]').join(""):null):null;
    const keep={};document.querySelectorAll("#cap,#bookform input,.goalform input,.weighform input").forEach(e=>keep[e.id||e.name]=e.value);
    const val=a&&a.value;let s=null;try{s=a.selectionStart}catch(e){}
    $("#app").innerHTML=h;lastHTML=h;
    document.querySelectorAll("#cap,#bookform input,.goalform input,.weighform input").forEach(e=>{const v=keep[e.id||e.name];if(v)e.value=v});
    if(sel){const n=$(sel);if(n){if(n.dataset.k)n.value=val;n.focus({preventScroll:true});if(s!=null)try{n.setSelectionRange(s,s)}catch(e){}}}
  }
  syncFields();scrub(ui.scrub);
}
let tt;function toast(m){const t=$("#toast");t.textContent=m;t.className="on";clearTimeout(tt);tt=setTimeout(()=>t.className="",3500)}

/* ---------- saving ---------- */
let timer;
function flush(){clearTimeout(timer);const q=Object.assign({},pending);for(const k in q){delete pending[k];const [w,d,f]=k.split("|");store.day(w,d,{f:{[f]:q[k]}})}}
document.addEventListener("input",e=>{const t=e.target;
  if(t.dataset.k){let v=t.value;
    if(t.dataset.p){const g=p=>{const x=t.parentNode.querySelector('[data-p='+p+']').value;return x===""?null:Math.max(0,Math.round(+x)||0)},h=g("h"),m=g("m");v=h==null&&m==null?"":Math.min(1440,(h||0)*60+(m||0))}
    else if(t.type==="number")v=v===""?"":Math.max(0,+v);
    pending[t.dataset.k]=v;syncFields();clearTimeout(timer);timer=setTimeout(flush,700)}
  if(t.name==="kind")t.form.querySelector(".countf").hidden=t.value!=="count";
});
document.addEventListener("change",e=>{const t=e.target;
  if(t.dataset.sel){ui[t.dataset.sel]=t.value;render()}
  if(t.dataset.k)flush();
  if(t.id==="start"&&/^20\d\d-\d\d-\d\d$/.test(t.value)){store.ch(Object.assign({},S.ch,{start:t.value}));ui.day=null;toast("Start date saved")}
  if(t.id==="file"&&t.files[0]){addPhoto(t.files[0]);t.value=""}
});
addEventListener("pagehide",flush);
document.addEventListener("visibilitychange",()=>{if(document.hidden)flush();else{roll();render()}});
let lastDay=today();function roll(){const t=today();if(t!==lastDay){if(ui.day===lastDay)ui.day=null;lastDay=t;render()}}
setInterval(roll,30000);
let rz;addEventListener("resize",()=>{clearTimeout(rz);rz=setTimeout(()=>render(),200)});

async function addPhoto(file){
  const job=ui.pend,cap=$("#cap")?$("#cap").value.trim():"";toast("Adding photo");
  try{
    const url=URL.createObjectURL(file),im=new Image();await new Promise((ok,no)=>{im.onload=ok;im.onerror=no;im.src=url});
    let side=1400,src;
    for(let i=0;i<6;i++){const k=Math.min(1,side/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement("canvas");c.width=Math.round(im.naturalWidth*k);c.height=Math.round(im.naturalHeight*k);c.getContext("2d").drawImage(im,0,0,c.width,c.height);src=c.toDataURL("image/jpeg",.8);if(src.length<450000)break;side*=.75}
    URL.revokeObjectURL(url);
    store.put("photos",uid(),{who:job.w,date:job.date,kind:ui.tab==="photos"?job.kind:"progress",cap,src,at:Date.now()});if($("#cap"))$("#cap").value="";toast("Photo added");
  }catch(e){toast("That file couldn't be opened. Try a JPG or PNG.")}
}
/* ---------- taps ---------- */
function go(o){flush();Object.assign(ui,{showw:false,sure:null,edit:null},o);render(true);scrollTo(0,0)}
const ACT={
  tab:d=>{if(d.t==="photos")store.openPhotos();go({tab:d.t,hist:null,scrub:null})},
  view:d=>{flush();ui.view=d.v;ui.scrub=null;render()},
  go:d=>go({tab:"today",hist:null,day:d.d}), hist:d=>{ui.from=ui.tab;go({hist:d.r,scrub:null})}, back:()=>go({hist:null}),
  tick:d=>{const r=S.ch.rules.find(x=>x.id===d.r),on=!get(d.w,ui.day).done[d.r],p={done:{[d.r]:on}};if(r.kind==="count")p.amt={[d.r]:on?r.goal:0};store.day(d.w,ui.day,p)},
  amt:d=>{const r=S.ch.rules.find(x=>x.id===d.r),cur=get(d.w,ui.day).amt[d.r]||0;let v=+d.v;if(Math.abs(cur-v)<.01)v=Math.max(0,Math.round((v-steps(r).s)*100)/100);store.day(d.w,ui.day,{amt:{[d.r]:v},done:{[d.r]:v>=r.goal-.01}})},
  felt:d=>{const c=get(d.w,ui.day).f[d.f];store.day(d.w,ui.day,{f:{[d.f]:+c===+d.v?"":+d.v}})},
  photo:d=>{ui.pend={kind:ui.pend.kind,w:d.w,date:ui.tab==="today"?ui.day:today()};$("#file").click()},
  kind:d=>{ui.pend.kind=d.v;render()}, showw:()=>{ui.showw=!ui.showw;render()}, delw:d=>sure(d.id,()=>store.weigh(d.id,null)), filter:d=>{ui.filter=d.v;render()},
  delphoto:d=>sure(d.id,()=>store.del("photos",d.id)), goaldone:d=>store.put("goals",d.id,{done:!S.goals[d.id].done}), delgoal:d=>sure(d.id,()=>store.del("goals",d.id)), delbook:d=>sure(d.id,()=>store.del("books",d.id)),
  bookdone:d=>store.put("books",d.id,{done:!S.books[d.id].done}),
  edit:d=>{ui.edit=d.id;ui.sure=null;render(true)}, canceledit:()=>{ui.edit=null;render(true)},
  delrule:(d,el)=>{if(ui.sure!==d.id){ui.sure=d.id;el.textContent="Tap again to remove";return}
    const t=today(),rs=S.ch.rules.map(r=>r.id!==d.id?r:(t<=S.ch.start||r.from===t?null:Object.assign({},r,{until:add(t,-1)}))).filter(Boolean);ui.edit=ui.sure=null;store.ch(Object.assign({},S.ch,{rules:rs}));render(true);toast("Rule removed")},
  sample:()=>{store.sample(!S.sample);scrollTo(0,0)}, out:()=>{flush();store.signOut()}, claim:d=>store.claim(d.w), reload:()=>location.reload(),
  reset:async()=>{const e=$("#login [name=email]").value.trim();if(!e){toast("Type your email first, then tap this again.");return}try{await store.reset(e);toast("If that email has an account, a link is on its way.")}catch(x){toast("Couldn't send that. Check the email address.")}}
};
function sure(id,fn){if(ui.sure===id){ui.sure=null;fn();render()}else{ui.sure=id;render()}}
document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");if(b&&!b.disabled)ACT[b.dataset.act](b.dataset,b)});
document.addEventListener("submit",async e=>{e.preventDefault();const f=e.target,v=n=>f.elements[n].value.trim();
  if(f.id==="login"){try{ui.err="";await store.signIn(v("email"),f.elements.pw.value)}catch(x){const em=v("email");ui.err=x.code==="auth/network-request-failed"?"No connection. Try again once you're online.":x.code==="auth/too-many-requests"?"Too many tries. Wait a few minutes, or reset your password.":"That email and password don't match.";render(true);$("#login [name=email]").value=em}}
  if(f.classList.contains("goalform")){const w=f.dataset.w,i=f.querySelector("input"),t=i.value.trim();if(t){i.value="";store.put("goals",uid(),{text:t,who:w,done:false,at:Date.now()})}}
  if(f.classList.contains("weighform")){const v=Math.round(+f.elements.lb.value*10)/10;if(v>=50&&v<=700){if(store.weigh(ui.hist?today():ui.day,v)){const i=$("[name=lb]");if(i)i.value="";toast("Weigh-in saved. Only the change is shared.")}}}
  if(f.id==="bookform"){const id=uid(),b={title:v("title"),author:v("author"),by:S.me,done:false,at:Date.now()};f.reset();store.put("books",id,b);toast("Book added")}
  if(f.classList.contains("ruleform")){const id=f.dataset.id,o={name:v("name"),detail:v("detail"),who:v("who"),kind:v("kind")};if(!o.name)return;
    if(o.kind==="count")Object.assign(o,{goal:Math.max(.1,+v("goal")||1),step:Math.max(.1,+v("step")||1),unit:v("unit")});
    const old=S.ch.rules.find(r=>r.id===id);let rs;
    if(old){const n=Object.assign({},old,o);if(o.kind!=="count"){delete n.goal;delete n.step;delete n.unit}rs=S.ch.rules.map(r=>r.id===id?n:r)}else{o.id=uid();if(today()>S.ch.start)o.from=today();rs=S.ch.rules.concat(o)}
    ui.edit=null;store.ch(Object.assign({},S.ch,{rules:rs}));render(true);toast("Rule saved")}
});
/* drag across the charts */
function scrub(i){
  const L=$(".lanes");if(!L)return;const lo=+L.dataset.lo,N=+L.dataset.n,at=i==null?Math.max(lo,elapsed()-1):Math.max(lo,Math.min(elapsed(),i));
  const sd=$("#scrubday");if(sd)sd.textContent="Showing day "+at+", "+short(dateOf(at))+".";
  L.querySelectorAll(".cross").forEach(c=>{const s=c.ownerSVGElement.dataset,x=+s.l+(at-lo)*(s.w-s.l-s.r)/(N-lo);c.setAttribute("x1",x);c.setAttribute("x2",x);c.setAttribute("visibility","visible")});
  L.querySelectorAll(".read").forEach(r=>{const m=METRIC[r.dataset.m];r.innerHTML=(sd?"":'<span class="soft">'+(at?"Day "+at:"Start")+'</span>')+people().map(w=>{const v=m.g(w,dateOf(at));return '<span class="'+CLS[w]+'"><i></i>'+(v==null?"none":v+m.u)+'</span>'}).join("")});
}
const mv=e=>{const s=e.target.closest&&e.target.closest(".lane svg");if(!s)return;const b=s.getBoundingClientRect(),d=s.dataset,L=$(".lanes").dataset,x=(e.clientX-b.left)*d.w/b.width;ui.scrub=Math.round(+L.lo+(x-d.l)/(d.w-d.l-d.r)*(L.n-L.lo));scrub(ui.scrub)};
document.addEventListener("pointermove",mv);document.addEventListener("pointerdown",mv);

(async()=>{try{store=DEMO?demoStore():await cloudStore();store.start()}catch(e){$("#app").innerHTML='<p class="loading">The site couldn\'t load. Check your connection and the values in config.js, then reload.</p>'}})();
})();
