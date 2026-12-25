import{CRIT,STATUS,COLORS,clamp,clean}from"./model.js";
const KEY="bem-me-quer.v1",$=id=>document.getElementById(id);
const PW=["Fofo (+3)","Conta muito (+6)","Casava amanhã (+9)"],CW=["Dá para relevar (−3)","Incomoda (−6)","Bandeira vermelha (−9)"];
const esc=s=>String(s).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
let list=[],picked=null,draft=null,isNew=false,petals=0,turn=0,names=[],toastT;
function local(){try{return(JSON.parse(localStorage.getItem(KEY))||[]).map(clean).filter(Boolean)}catch(e){return[]}}
async function api(method,path,body){
 let r;
 try{r=await fetch("api/"+path,{method,headers:body?{"content-type":"application/json"}:{},body:body&&JSON.stringify(body)})}
 catch(e){throw new Error("Sem conexão com o jardim. Confira a internet e tente de novo.")}
 const d=await r.json().catch(()=>null);
 if(r.ok)return d;
 const err=new Error(r.status===401?"Sua sessão terminou. Entre de novo em outra aba e repita.":d&&d.error||"O jardim não respondeu. Tente de novo.");err.status=r.status;throw err;
}
function put(ps){const m=new Map(list.map(p=>[p.id,p]));ps.forEach(p=>m.set(p.id,p));list=[...m.values()]}
async function saveMany(ps){put((await api("POST","suitors",ps)).suitors);render()}
async function busy(b,f){b.disabled=true;try{await f()}catch(e){toast(e.message)}finally{b.disabled=false}}
function toast(m){$("toast").textContent=m;$("toast").hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>$("toast").hidden=true,3500)}
const sum=a=>a.reduce((s,i)=>s+i.w,0);
const base=p=>CRIT.reduce((s,[k])=>s+p.r[k],0)/(CRIT.length*5)*100;
const score=p=>Math.round(clamp(base(p)+3*sum(p.pros)-3*sum(p.cons),0,100));
const pts=n=>n+(n===1?" ponto":" pontos");
const statusName=p=>STATUS.find(s=>s[0]===p.status)[1];
const active=()=>list.filter(p=>p.status!=="fora").sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name));

function flower(p,label){
 const good=p.pros.map(i=>[1,i.w]),bad=p.cons.map(i=>[0,i.w]),all=[];
 const n=good.length+bad.length;
 for(let i=0,b=0;i<n;i++){const due=Math.floor((i+1)*bad.length/n);if(due>b){all.push(bad[b]);b++}else all.push(good[i-b])}
 const src=all.slice(),gap=Math.max(0,8-n);for(let i=0;i<gap;i++)src.splice(Math.round((i+1)*src.length/(gap-i+1))+0,0,[2,1]);
 const w=clamp(150/src.length,7,19);
 const body=src.map(([k,s],i)=>{const a=360/src.length*i,len=k===0?17+s*2:k===2?24:23+s*5;
  return k===0?`<g transform="rotate(${a})"><path d="M0-16Q${w*.9}-${18+len*.5} ${w*.45}-${16+len}Q-${w*.5}-${14+len*.7} 0-16Z" fill="#cbb6c7" stroke="#846a80" stroke-width="2" stroke-dasharray="4 3"/></g>`
  :`<ellipse transform="rotate(${a})" cy="${-14-len/2}" rx="${w}" ry="${len/2+4}" fill="${k===2?'#ffe9f1':p.color}" stroke="#470a33" stroke-width="1.6"/>`}).join("");
 return`<svg class="flower" viewBox="-64 -64 128 128" aria-hidden="true">${body}<circle r="20" fill="#ffcb3d" stroke="#470a33" stroke-width="1.6"/>${label==null?"":`<text y="6.5" text-anchor="middle" font-family="Bagel,Figtree,sans-serif" font-size="19" fill="#470a33">${label}</text>`}</svg>`;
}
function render(){
 const a=active(),mine=local();
 $("bring").hidden=!mine.length;$("bringText").textContent=mine.length===1?"Um pretendente foi cadastrado aqui antes de existir a conta.":mine.length+" pretendentes foram cadastrados aqui antes de existir a conta.";
 $("garden").hidden=!a.length;$("empty").hidden=!!list.length;
 $("garden").innerHTML=a.map(p=>{const s=score(p);return`<li><button class="plant" data-id="${p.id}" aria-label="${esc(p.name)}, ${pts(s)}, ${statusName(p)}. Abrir">${flower(p,s)}<span class="stem" style="height:${78+s*1.7}px"></span><span class="tag"><b>${esc(p.name)}</b><span>${statusName(p)}</span></span></button></li>`}).join("");
 const out=list.filter(p=>p.status==="fora");$("compost").hidden=!out.length;
 $("compostList").innerHTML=out.map(p=>`<li><button data-id="${p.id}">${esc(p.name)}, ${pts(score(p))}</button></li>`).join("");
 renderCompare(a);
}
function renderCompare(a){
 if(picked&&picked.length&&!a.some(p=>picked.includes(p.id)))picked=null;
 if(picked===null&&a.length>1)picked=a.slice(0,2).map(p=>p.id);
 const chosenIds=(picked||[]).filter(id=>a.some(p=>p.id===id));
 if(a.length<2){$("compare").innerHTML="<p>Plante pelo menos dois pretendentes para colocar um ao lado do outro.</p>";return}
 const c=a.filter(p=>chosenIds.includes(p.id));
 let h=`<fieldset class="chips"><legend>Escolha dois ou três para comparar.</legend>${a.map(p=>{const on=chosenIds.includes(p.id);return`<label><input type="checkbox" value="${p.id}" ${on?"checked":""} ${!on&&c.length>2?"disabled":""}><span>${esc(p.name)}</span></label>`}).join("")}</fieldset>`;
 if(c.length>1){
  const d=score(c[0])-score(c[1]);
  const wins=CRIT.filter(([k])=>c.slice(1).every(p=>c[0].r[k]>p.r[k])).map(x=>x[1].toLowerCase());
  h+=`<p class="verdict">${d?`${esc(c[0].name)} está na frente por ${pts(d)}.`:`Empate entre ${c.filter(p=>score(p)===score(c[0])).map(p=>esc(p.name)).join(" e ")}.`}</p>`;
  if(d&&wins.length)h+=`<p style="margin:0">Ganha em ${new Intl.ListFormat("pt-BR").format(wins)}.</p>`;
  const row=(t,f,show)=>{const v=c.map(f),m=Math.max(...v),dif=v.some(x=>x!==m);return`<tr><th scope="row">${t}</th>${c.map((p,i)=>`<td class="${dif&&v[i]===m?"best":""}"><span class="n">${show(v[i])}</span>${dif&&v[i]===m?' <span role="img" aria-label="melhor">♥</span>':""}</td>`).join("")}</tr>`};
  const items=(t,k,sg)=>`<tr><th scope="row">${t}</th>${c.map(p=>`<td>${p[k].length?`<ul>${[...p[k]].sort((x,y)=>y.w-x.w).map(i=>`<li>${esc(i.t)} <span class="n">(${sg}${i.w*3})</span></li>`).join("")}</ul>`:"Nenhum ainda"}</td>`).join("")}</tr>`;
  h+=`<table style="--cols:${c.length}"><thead><tr><td></td>${c.map(p=>`<th scope="col">${flower(p,score(p))}${esc(p.name)}</th>`).join("")}</tr></thead><tbody>${row("Pontuação",score,pts)}${CRIT.map(([k,t])=>row(t,p=>p.r[k],v=>v+" de 5")).join("")}${items("Prós","pros","+")}${items("Contras","cons","−")}</tbody></table><button class="btn" id="ask">Deixar a flor decidir</button>`;
 }
 $("compare").innerHTML=h;
}
function open(p){
 isNew=!p;draft=p?structuredClone(p):clean({name:"x",color:COLORS[list.length%COLORS.length][0]});if(isNew)draft.name="";
 $("name").value=draft.name;$("met").value=draft.met;$("status").value=draft.status;
 $("del").hidden=isNew;$("del").textContent="Excluir";
 $("prosText").value=$("consText").value="";$("prosW").value=$("consW").value="1";
 document.querySelectorAll("#colors input").forEach(i=>i.checked=i.value===draft.color);
 CRIT.forEach(([k])=>$("r-"+k).value=draft.r[k]);
 $("name").removeAttribute("aria-invalid");preview();items("pros");items("cons");$("editor").showModal();$("editor").scrollTop=0;
}
function preview(){
 const s=score(draft);$("edTitle").textContent=draft.name.trim()||"Nova flor";$("edFlower").innerHTML=flower(draft,s);
 $("edScore").textContent=pts(s)+(s>=85?". Já pode escolher o buquê.":s>=65?". Está florescendo.":s>=40?". Precisa de mais rega.":". Essa flor está pedindo socorro.");
 CRIT.forEach(([k])=>$("o-"+k).textContent=draft.r[k]+" de 5");
}
function items(k){const W=k==="pros"?PW:CW;$(k+"List").innerHTML=draft[k].map((i,n)=>`<li><div>${esc(i.t)}<small>${W[i.w-1]}</small></div><button type="button" class="x" data-rm="${k}" data-n="${n}" aria-label="Remover ${esc(i.t)}">×</button></li>`).join("")}
function add(k){const t=$(k+"Text"),v=t.value.trim();if(!v)return false;draft[k].push({t:v,w:+$(k+"W").value});t.value="";items(k);preview();return true}

$("status").innerHTML=STATUS.map(([v,t])=>`<option value="${v}">${t}</option>`).join("");
$("prosW").innerHTML=PW.map((t,i)=>`<option value="${i+1}">${t}</option>`).join("");
$("consW").innerHTML=CW.map((t,i)=>`<option value="${i+1}">${t}</option>`).join("");
$("colors").innerHTML=COLORS.map(([c,t])=>`<label><input type="radio" name="color" value="${c}" aria-label="${t}" title="${t}" style="--c:${c};border:2px solid #470a33"></label>`).join("");
$("rates").innerHTML=CRIT.map(([k,t])=>`<label class="field rate">${t}<output id="o-${k}"></output><input type="range" min="0" max="5" step="1" id="r-${k}" data-r="${k}"></label>`).join("");
$("emptyFlower").innerHTML=$("guestFlower").innerHTML=flower({pros:[1,3,2,3,1,2].map(w=>({w})),cons:[{w:2}],color:COLORS[0][0]},"♥");

$("new").onclick=()=>open();
$("garden").onclick=$("compostList").onclick=e=>{const b=e.target.closest("[data-id]");if(b)open(list.find(p=>p.id===b.dataset.id))};
$("form").addEventListener("input",e=>{const t=e.target;if(t.dataset.r)draft.r[t.dataset.r]=+t.value;else if(t.name==="color")draft.color=t.value;else if(["name","met","status"].includes(t.id))draft[t.id]=t.value;else return;preview()});
$("form").addEventListener("click",e=>{const t=e.target;if(t.dataset.add){add(t.dataset.add);$(t.dataset.add+"Text").focus()}else if(t.dataset.rm){draft[t.dataset.rm].splice(+t.dataset.n,1);items(t.dataset.rm);preview();$(t.dataset.rm+"Text").focus()}});
["pros","cons"].forEach(k=>$(k+"Text").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();add(k)}}));
$("form").onsubmit=async e=>{e.preventDefault();add("pros");add("cons");
 if(!draft.name.trim()){$("name").setAttribute("aria-invalid","true");$("name").focus();toastIn("Dê um nome ou apelido para salvar.");return}
 $("submit").disabled=true;
 try{const p=(await api("PUT","suitors/"+draft.id,draft)).suitor;put([p]);$("editor").close();render();toast(p.name+(isNew?" entrou no jardim.":": alterações salvas."))}
 catch(x){toastIn(x.message)}finally{$("submit").disabled=false}};
function toastIn(m){$("edScore").textContent=m;$("editor").scrollTop=0}
$("cancel").onclick=()=>$("editor").close();
$("del").onclick=async()=>{if($("del").textContent==="Excluir"){$("del").textContent="Excluir de vez?";return}$("del").disabled=true;
 try{await api("DELETE","suitors/"+draft.id);list=list.filter(p=>p.id!==draft.id);$("editor").close();render();toast(draft.name+" foi excluído do jardim.")}
 catch(x){toastIn(x.message)}finally{$("del").disabled=false}};
$("compare").addEventListener("change",e=>{if(e.target.type!=="checkbox")return;const id=e.target.value;picked=(picked||[]).filter(x=>x!==id&&list.some(p=>p.id===x&&p.status!=="fora"));if(e.target.checked)picked.push(id);renderCompare(active());const f=document.querySelector(`#compare input[value="${id}"]`);if(f)f.focus()});
$("compare").addEventListener("click",e=>{if(e.target.id!=="ask")return;names=active().filter(p=>picked.includes(p.id)).map(p=>p.name);petals=8+Math.floor(Math.random()*6);turn=Math.floor(Math.random()*names.length);$("say").textContent="Pense com carinho…";$("pluck").hidden=false;drawOracle();$("oracle").showModal()});
let total=0;
function drawOracle(){if($("oracle").open===false)total=petals;const w=clamp(150/total,9,17);$("orFlower").innerHTML=`<svg viewBox="-64 -64 128 128" aria-hidden="true">${Array.from({length:petals},(_,i)=>`<ellipse transform="rotate(${360/total*i})" cy="-34" rx="${w}" ry="24" fill="#c2185b" stroke="#470a33" stroke-width="1.6"/>`).join("")}<circle r="18" fill="#ffcb3d" stroke="#470a33" stroke-width="1.6"/></svg>`}
$("pluck").onclick=()=>{if(petals<1)return;petals--;const n=names[turn++%names.length];$("say").textContent=petals?n+"…":"A flor escolheu "+n+"!";drawOracle();if(!petals){$("pluck").hidden=true;$("orClose").focus()}};
$("orClose").onclick=()=>$("oracle").close();
$("export").onclick=()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(list,null,1)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="bem-me-quer.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
$("import").onclick=()=>$("file").click();
$("file").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;let inn=[];try{inn=JSON.parse(await f.text()).map(clean).filter(Boolean)}catch(x){}
 if(!inn.length){toast("Esse arquivo não é uma cópia do Bem-me-quer.");return}
 busy($("import"),async()=>{await saveMany(inn);toast("Cópia aberta. O que já estava aqui foi mantido.")})};
$("bringBtn").onclick=()=>busy($("bringBtn"),async()=>{await saveMany(local());localStorage.removeItem(KEY);render();toast("Tudo na sua conta.")});
$("samples").onclick=()=>{const m=(name,met,status,color,v,pros,cons)=>clean({name,met,status,color,r:Object.fromEntries(CRIT.map(([k],i)=>[k,v[i]])),pros:pros.map(([t,w])=>({t,w})),cons:cons.map(([t,w])=>({t,w}))});
 busy($("samples"),()=>saveMany([m("Boto","Festa na beira do rio","papo",COLORS[0][0],[5,4,3,4,0],[["Dança muito bem",2],["Sempre de terno branco",1],["Nada como ninguém",1]],[["Some antes de amanhecer",3],["Nunca tira o chapéu",2]]),m("Príncipe Encantado","Baile no castelo","saindo",COLORS[1][0],[3,2,4,2,5],[["Tem cavalo próprio",1],["Devolve sapato perdido",3],["Família bem estruturada",2]],[["A madrasta vem junto",2]]),m("Saci","Num redemoinho","olho",COLORS[2][0],[3,5,2,4,1],[["Faz rir até chorar",3]],[["Esconde as coisas da casa",2],["Vive fumando cachimbo",2]])]))};
let loginUrl="";
$("logout").onclick=()=>busy($("logout"),async()=>{const r=await fetch(loginUrl+"/api/auth/sign-out",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:"{}"}).catch(()=>null);if(!r||!r.ok)throw new Error("Não deu para sair. Tente de novo.");location.reload()});
$("retry").onclick=()=>location.reload();
async function start(){
 try{
  loginUrl=(await api("GET","config")).loginUrl;
  $("login").href=loginUrl+"/?redirect="+encodeURIComponent(location.origin+"/");
  list=(await api("GET","suitors")).suitors;
  $("new").hidden=$("main").hidden=$("foot").hidden=false;render();
 }catch(e){if(e.status===401)$("guest").hidden=false;else{$("failedText").textContent=e.message;$("failed").hidden=false}}
}
start();
