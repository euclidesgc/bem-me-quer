import{CRIT,STATUS,COLORS,clamp,clean}from"./model.js";
import{esc,score,pts,statusName,flower,request,STANCES}from"./view.js";
const KEY="bem-me-quer.v1",$=id=>document.getElementById(id);
const PW=["Fofo (+3)","Conta muito (+6)","Casava amanhã (+9)"],CW=["Dá para relevar (−3)","Incomoda (−6)","Bandeira vermelha (−9)"];
let advices=[],counselors=[],list=[],picked=null,draft=null,isNew=false,petals=0,turn=0,names=[],toastT;
function local(){try{return(JSON.parse(localStorage.getItem(KEY))||[]).map(clean).filter(Boolean)}catch(e){return[]}}
async function api(...args){try{return await request(...args)}catch(e){if(e.status===401)e.message="Sua sessão terminou. Entre de novo em outra aba e repita.";throw e}}
const opinionsOn=p=>advices.filter(x=>x.suitorId===p.id);
function tally(p){const o=opinionsOn(p),yes=o.filter(x=>x.stance==="bem").length;return o.length?yes+" a favor, "+(o.length-yes)+" contra":""}
function put(ps){const m=new Map(list.map(p=>[p.id,p]));ps.forEach(p=>m.set(p.id,p));list=[...m.values()]}
async function saveMany(ps){put((await api("POST","suitors",ps)).suitors);render()}
async function busy(b,f){b.disabled=true;try{await f()}catch(e){toast(e.message)}finally{b.disabled=false}}
function toast(m){$("toast").textContent=m;$("toast").hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>$("toast").hidden=true,3500)}
const active=()=>list.filter(p=>p.status!=="fora").sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name));

function render(){
 const a=active(),mine=local();
 $("bring").hidden=!mine.length;$("bringText").textContent=mine.length===1?"Um pretendente foi cadastrado aqui antes de existir a conta.":mine.length+" pretendentes foram cadastrados aqui antes de existir a conta.";
 $("garden").hidden=!a.length;$("empty").hidden=!!list.length;
 $("garden").innerHTML=a.map(p=>{const s=score(p);return`<li><button class="plant" data-id="${p.id}" aria-label="${esc(p.name)}, ${pts(s)}, ${statusName(p)}${tally(p)?", pitacos: "+tally(p):""}. Abrir">${flower(p,s)}<span class="stem" style="height:${78+s*1.7}px"></span><span class="tag"><b>${esc(p.name)}</b><span>${statusName(p)}</span>${tally(p)?`<span class="tally">${tally(p)}</span>`:""}</span></button></li>`}).join("");
 const out=list.filter(p=>p.status==="fora");$("compost").hidden=!out.length;
 $("compostList").innerHTML=out.map(p=>`<li><button data-id="${p.id}">${esc(p.name)}, ${pts(score(p))}</button></li>`).join("");
 $("people").innerHTML=counselors.map(c=>{const n=advices.filter(x=>x.counselorId===c.id).length;return`<li><div><b>${esc(c.name)}</b>${n===0?"Nenhum pitaco ainda":n===1?"1 pitaco":n+" pitacos"}</div><button class="btn soft" data-drop="${c.id}">Remover</button></li>`}).join("");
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
  h+=`<table style="--cols:${c.length}"><thead><tr><td></td>${c.map(p=>`<th scope="col">${flower(p,score(p))}${esc(p.name)}</th>`).join("")}</tr></thead><tbody>${row("Pontuação",score,pts)}${CRIT.map(([k,t])=>row(t,p=>p.r[k],v=>v+" de 5")).join("")}${items("Prós","pros","+")}${items("Contras","cons","−")}${c.some(p=>tally(p))?`<tr><th scope="row">Pitacos</th>${c.map(p=>`<td>${tally(p)||"Nenhum ainda"}</td>`).join("")}</tr>`:""}</tbody></table><button class="btn" id="ask">Deixar a flor decidir</button>`;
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
 const o=opinionsOn(draft);$("opinionsBox").hidden=!o.length;
 $("opinions").innerHTML=o.map(x=>`<li><b>${esc(x.name)}: ${STANCES[x.stance]}</b>${x.text?`<p>${esc(x.text)}</p>`:""}</li>`).join("");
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
$("bringBtn").onclick=()=>busy($("bringBtn"),async()=>{await saveMany(local());localStorage.removeItem(KEY);render();toast("Tudo na sua conta.")});
$("samples").onclick=()=>{const m=(name,met,status,color,v,pros,cons)=>clean({name,met,status,color,r:Object.fromEntries(CRIT.map(([k],i)=>[k,v[i]])),pros:pros.map(([t,w])=>({t,w})),cons:cons.map(([t,w])=>({t,w}))});
 busy($("samples"),()=>saveMany([m("Boto","Festa na beira do rio","papo",COLORS[0][0],[5,4,3,4,0],[["Dança muito bem",2],["Sempre de terno branco",1],["Nada como ninguém",1]],[["Some antes de amanhecer",3],["Nunca tira o chapéu",2]]),m("Príncipe Encantado","Baile no castelo","saindo",COLORS[1][0],[3,2,4,2,5],[["Tem cavalo próprio",1],["Devolve sapato perdido",3],["Família bem estruturada",2]],[["A madrasta vem junto",2]]),m("Saci","Num redemoinho","olho",COLORS[2][0],[3,5,2,4,1],[["Faz rir até chorar",3]],[["Esconde as coisas da casa",2],["Vive fumando cachimbo",2]])]))};
$("invite").onsubmit=e=>{e.preventDefault();const name=$("counselorName").value.trim();if(!name)return;
 busy($("inviteBtn"),async()=>{const{counselor,token}=await api("POST","counselors",{name});counselors.push(counselor);$("counselorName").value="";
  $("link").value=location.origin+"/conselho#"+token;$("linkText").textContent="Convite de "+counselor.name+" pronto. Envie agora: por segurança, este link não aparece de novo.";
  $("share").hidden=!navigator.share;$("linkBox").hidden=false;render();$("linkText").focus()})};
$("share").onclick=()=>navigator.share({text:"Quero o seu pitaco sobre os meus pretendentes:",url:$("link").value}).catch(()=>{});
$("copy").onclick=async()=>{try{await navigator.clipboard.writeText($("link").value);toast("Link copiado.")}catch(e){$("link").select();toast("Copie o link selecionado.")}};
$("people").onclick=e=>{const b=e.target.closest("[data-drop]");if(!b)return;if(!b.dataset.sure){b.dataset.sure="1";b.textContent="Remover com os pitacos?";return}
 busy(b,async()=>{const id=b.dataset.drop;await api("DELETE","counselors/"+id);counselors=counselors.filter(c=>c.id!==id);advices=advices.filter(x=>x.counselorId!==id);$("linkBox").hidden=true;render();toast("O convite não vale mais.")})};
let loginUrl="",own=false;
$("logout").onclick=()=>busy($("logout"),async()=>{if(own){await api("POST","logout");location.reload();return}const r=await fetch(loginUrl+"/api/auth/sign-out",{method:"POST",credentials:"include",headers:{"content-type":"application/json"},body:"{}"}).catch(()=>null);if(!r||!r.ok)throw new Error("Não deu para sair. Tente de novo.");location.reload()});
$("leave").onclick=()=>{const b=$("leave");if(!b.dataset.sure){b.dataset.sure="1";b.textContent="Apagar tudo para sempre?";return}
 busy(b,async()=>{await api("DELETE","account");localStorage.removeItem(KEY);location.reload()})};
$("retry").onclick=()=>location.reload();
async function enter(form,f){const b=form.querySelector(".btn");b.disabled=true;$("enterError").textContent="";try{await f()}catch(e){$("enterError").textContent=e.message}finally{b.disabled=false}}
$("emailForm").onsubmit=e=>{e.preventDefault();enter(e.target,async()=>{const email=$("email").value.trim();await request("POST","code",{email});
 $("codeText").textContent="Enviamos um código para "+email+". Ele vale por 10 minutos. Se não chegar, veja o spam.";$("guestText").hidden=$("emailForm").hidden=true;$("codeForm").hidden=false;$("code").value="";$("code").focus()})};
$("codeForm").onsubmit=e=>{e.preventDefault();enter(e.target,async()=>{await request("POST","code/check",{code:$("code").value});location.replace("/")})};
$("otherEmail").onclick=()=>{$("enterError").textContent="";$("codeForm").hidden=true;$("guestText").hidden=$("emailForm").hidden=false;$("email").focus()};
$("nameForm").onsubmit=e=>{e.preventDefault();const b=e.target.querySelector(".btn");busy(b,async()=>{await api("PUT","me",{name:$("ownName").value});location.reload()})};
async function start(){
 try{
  const c=await api("GET","config");loginUrl=c.loginUrl;own=c.own;$("leave").hidden=!own;
  $("loginError").hidden=!location.search.includes("entrada=falhou");
  $("emailForm").hidden=!c.code;$("login").hidden=own&&!c.google;
  if(c.code)$("guestText").textContent="Digite seu e-mail e receba um código para entrar. Se for a primeira vez, sua conta é criada na hora, sem senha.";
  if(own){$("login").href="/auth/google";$("login").textContent="Entrar com Google"}else $("login").href=loginUrl+"/?redirect="+encodeURIComponent(location.origin+"/");
  const d=await api("GET","suitors");({suitors:list,advices,counselors}=d);
  if(own&&!d.name){$("naming").hidden=false;return}
  $("new").hidden=$("main").hidden=$("foot").hidden=false;render();
 }catch(e){if(e.status===401)$("guest").hidden=false;else{$("failedText").textContent=e.message;$("failed").hidden=false}}
}
start();
