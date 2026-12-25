import{CRIT,STATUS,COLORS,clamp,clean}from"./model.js";
import{esc,score,pts,statusName,flower,request,STANCES}from"./view.js";
const KEY="bem-me-quer.v1",$=id=>document.getElementById(id);
const PW=["Fofo (+3)","Conta muito (+6)","Casava amanhã (+9)"],CW=["Dá para relevar (−3)","Incomoda (−6)","Bandeira vermelha (−9)"];
let advices=[],counselors=[],list=[],picked=null,draft=null,isNew=false,petals=0,turn=0,names=[],toastT;
function local(){try{return(JSON.parse(localStorage.getItem(KEY))||[]).map(clean).filter(Boolean)}catch(e){return[]}}
async function api(...args){try{return await request(...args)}catch(e){if(e.status===401)e.message="Sua sessão terminou. Entre de novo em outra aba e repita.";throw e}}
const SEEN="bem-me-quer.pitacos-lidos",VIEWS=["jardim","pitacos","comparar","conselheiros"];
let view="jardim",shown=new Set(),returnTo=null,original=null;
const adviceKey=x=>[x.counselorId,x.suitorId,x.updatedAt].join("/");
function seen(){try{return new Set(JSON.parse(localStorage.getItem(SEEN))||[])}catch(e){return new Set()}}
const unread=()=>{const s=seen();return advices.filter(x=>!s.has(adviceKey(x)))};
function markSeen(xs){const s=seen();xs.forEach(x=>s.add(adviceKey(x)));try{localStorage.setItem(SEEN,JSON.stringify(advices.map(adviceKey).filter(k=>s.has(k))))}catch(e){}}
const howMany=n=>n===1?"1 pitaco":n+" pitacos";
function when(x){const d=new Date(x.updatedAt.replace(" ","T")+"Z"),day=v=>new Date(v).setHours(0,0,0,0),n=Math.round((day(Date.now())-day(d))/864e5);return n<1?"hoje":n===1?"ontem":d.toLocaleDateString("pt-BR",{day:"numeric",month:"long"})}
const adviceHtml=(x,isFresh,about="")=>`<li class="${x.stance}"><div class="by"><b>${esc(x.name)}</b>${isFresh?'<span class="fresh">Novo</span>':""}<span>${when(x)}</span></div><p class="stanceline">${STANCES[x.stance]}${about}</p>${x.text?`<p>${esc(x.text)}</p>`:""}</li>`;
const opinionsOn=p=>advices.filter(x=>x.suitorId===p.id);
function tally(p){const o=opinionsOn(p),yes=o.filter(x=>x.stance==="bem").length;return o.length?yes+" a favor, "+(o.length-yes)+" contra":""}
function put(ps){const m=new Map(list.map(p=>[p.id,p]));ps.forEach(p=>m.set(p.id,p));list=[...m.values()]}
async function saveMany(ps){put((await api("POST","suitors",ps)).suitors);render()}
async function busy(b,f){b.disabled=true;try{await f()}catch(e){toast(e.message)}finally{b.disabled=false}}
function toast(m){$("toast").textContent=m;$("toast").hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>$("toast").hidden=true,3500)}
const active=()=>list.filter(p=>p.status!=="fora").sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name));

function render(){
 const a=active(),mine=local(),news=unread();
 $("bring").hidden=!mine.length;$("bringText").textContent=mine.length===1?"Um pretendente foi cadastrado aqui antes de existir a conta.":mine.length+" pretendentes foram cadastrados aqui antes de existir a conta.";
 $("garden").hidden=!a.length;document.querySelector(".about").hidden=!!a.length;$("empty").hidden=!!list.length;
 $("garden").innerHTML=a.map(p=>{const s=score(p);return`<li><button class="plant" data-id="${p.id}" aria-label="${esc(p.name)}, ${pts(s)}, ${statusName(p)}${tally(p)?", pitacos: "+tally(p):""}. Abrir">${flower(p,s)}<span class="stem" style="height:${78+s*1.7}px"></span><span class="tag"><b>${esc(p.name)}</b><span>${statusName(p)}</span>${chip(p,news)}</span></button></li>`}).join("");
 renderNews(news);renderFeed();
 const g=$("garden");$("hint").textContent=!a.length?"":"Toque numa flor para abrir a ficha. Quanto mais pontos, mais alta ela cresce."+(g.scrollWidth>g.clientWidth+4?" Arraste para o lado para ver todas.":"");
 const out=list.filter(p=>p.status==="fora");$("compost").hidden=!out.length;
 $("compostList").innerHTML=out.map(p=>`<li><button data-id="${p.id}">${esc(p.name)}, ${pts(score(p))}</button></li>`).join("");
 $("people").innerHTML=counselors.map(c=>{const n=advices.filter(x=>x.counselorId===c.id).length;return`<li><div><b>${esc(c.name)}</b>${n?`<a href="#pitacos" class="quiet">Ler ${howMany(n)}</a>`:"Nenhum pitaco ainda"}</div><button class="btn soft" data-drop="${c.id}">Remover</button></li>`}).join("");
 renderCompare(a);
}
function chip(p,news){const n=opinionsOn(p).length,f=news.filter(x=>x.suitorId===p.id).length;return n?`<span class="tally${f?" has-new":""}">${f?f+(f===1?" pitaco novo":" pitacos novos"):howMany(n)}</span>`:""}
function renderNews(news){
 document.querySelectorAll(".badge").forEach(b=>{b.hidden=!news.length;b.textContent=news.length;b.setAttribute("aria-label",news.length+(news.length===1?" novo":" novos"))});
 const last=news.at(-1),p=last&&list.find(q=>q.id===last.suitorId);$("news").hidden=!p;if(!p)return;
 $("news").innerHTML=`<span>${news.length===1?`<b>${esc(last.name)}</b> deu um pitaco sobre <b>${esc(p.name)}</b>`:`Você tem <b>${news.length} pitacos novos</b>`}</span><span class="go">Ler</span>`;
}
function renderFeed(){
 if(!advices.length){$("feed").innerHTML=`<p>${counselors.length?"Ninguém opinou ainda. Quando um conselheiro der um pitaco, ele aparece aqui.":"Aqui aparecem as opiniões de quem você convidar. Chame alguém de confiança."}</p><a class="btn" href="#conselheiros">${counselors.length?"Convidar mais alguém":"Convidar conselheiro"}</a>`;return}
 $("feed").innerHTML=list.map(p=>[p,opinionsOn(p).reverse()]).filter(([,o])=>o.length).sort(([,a],[,b])=>b[0].updatedAt.localeCompare(a[0].updatedAt))
  .map(([p,o])=>`<article class="about-one"><button class="who" data-id="${p.id}">${flower(p,score(p))}<span><b>${esc(p.name)}</b><span>${tally(p)}</span></span><span class="go">Ver ficha</span></button><ul class="opinions">${o.map(x=>adviceHtml(x,shown.has(adviceKey(x)))).join("")}</ul></article>`).join("");
}
function go(focus){
 const v=location.hash.slice(1);view=VIEWS.includes(v)?v:"jardim";document.body.dataset.view=view;
 document.querySelectorAll("[data-go]").forEach(a=>a.dataset.go===view?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));
 ["card","editor","oracle"].forEach(d=>{returnTo=null;if($(d).open)$(d).close()});
 readFeed();render();
 if(focus){scrollTo(0,0);document.querySelector(`main [data-view="${view}"] h2[tabindex]`)?.focus({preventScroll:true})}
}
function readFeed(){if(view==="pitacos"){const n=unread();shown=new Set(n.map(adviceKey));markSeen(n)}else shown=new Set()}
function openCard(p){
 const o=opinionsOn(p).reverse(),fresh=new Set(unread().map(adviceKey)),s=score(p);markSeen(o);
 $("cardTitle").textContent=p.name;$("cardFlower").innerHTML=flower(p,s);$("cardInfo").textContent=pts(s)+". "+statusName(p)+"."+(p.met?" Vocês se conheceram em: "+p.met+".":"");
 const traits=(t,k,sg)=>`<section><h3>${t}</h3>${p[k].length?`<ul class="items">${p[k].map(i=>`<li><div>${esc(i.t)}</div><b>${sg}${i.w*3}</b></li>`).join("")}</ul>`:"<p>Nenhum ainda.</p>"}</section>`;
 $("cardBody").innerHTML=`<section><h3>Pitacos</h3>${o.length?`<p>${tally(p)}</p><ul class="opinions">${o.map(x=>adviceHtml(x,fresh.has(adviceKey(x)))).join("")}</ul>`:'<p>Ninguém opinou ainda. <a href="#conselheiros">Convidar conselheiro</a></p>'}</section><div class="two">${traits("Prós","pros","+")}${traits("Contras","cons","−")}</div><section><h3>Notas do coração</h3><dl class="notes">${CRIT.map(([k,t])=>`<div><dt>${t}</dt><dd>${p.r[k]} de 5</dd></div>`).join("")}</dl></section>`;
 $("cardEdit").onclick=()=>{$("card").close();open(p);returnTo=p.id};showDialog("card");$("card").scrollTop=0;render();
}
function renderCompare(a){
 const numbersOpen=!!$("numbers")?.open;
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
  const best=(v,all)=>v===Math.max(...all)&&all.some(x=>x!==v);
  const bars=(f,max,name)=>{const all=c.map(f);return`<ul class="bars">${c.map((p,i)=>`<li class="${best(all[i],all)?"best":""}"><span class="name">${name(p)}</span><span class="track" aria-hidden="true"><span class="bar" style="width:${all[i]/max*100}%;--c:${p.color}"></span></span><span class="value">${all[i]}${best(all[i],all)?' <span role="img" aria-label="melhor">♥</span>':""}</span></li>`).join("")}</ul>`};
  const weight=(p,k)=>p[k].reduce((s,x)=>s+x.w*3,0),top=Math.max(1,...c.flatMap(p=>[weight(p,"pros"),weight(p,"cons")]));
  const side=(p,k,sign,label)=>`<span class="side ${k}"><span class="bar" aria-hidden="true" style="--w:${weight(p,k)/top}"></span><span class="value"><span class="sr">${label}: </span>${weight(p,k)?sign:""}${weight(p,k)}</span></span>`;
  const table=(rows,label)=>`<table style="--cols:${c.length}" aria-label="${label}"><thead><tr><td></td>${c.map(p=>`<th scope="col">${flower(p,score(p))}${esc(p.name)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
  h+=`<section class="chart"><h3>Pontuação</h3><p>De 0 a 100.</p>${bars(score,100,p=>flower(p)+esc(p.name))}</section>
  <section class="chart"><h3>Notas do coração</h3><p>De 0 a 5 em cada quesito.</p><div class="crits">${CRIT.map(([k,t])=>`<div><h4>${t}</h4>${bars(p=>p.r[k],5,p=>esc(p.name))}</div>`).join("")}</div></section>
  <section class="chart"><h3>Prós e contras</h3><p>Quantos pontos os contras tiram e os prós somam.</p><div class="sides" aria-hidden="true"><b>Contras</b><b>Prós</b></div><ul class="versus">${c.map(p=>`<li><span class="name">${esc(p.name)}</span>${side(p,"cons","−","Contras")}${side(p,"pros","+","Prós")}</li>`).join("")}</ul>
  ${table(items("Prós","pros","+")+items("Contras","cons","−")+(c.some(p=>tally(p))?`<tr><th scope="row">Pitacos</th>${c.map(p=>`<td>${tally(p)?`${tally(p)}<br><button class="link" data-id="${p.id}">Ler ${howMany(opinionsOn(p).length)}</button>`:"Nenhum ainda"}</td>`).join("")}</tr>`:""),"Prós, contras e pitacos")}</section>
  <details id="numbers" ${numbersOpen?"open":""}><summary>Ver os números em tabela</summary>${table(row("Pontuação",score,pts)+CRIT.map(([k,t])=>row(t,p=>p.r[k],v=>v+" de 5")).join(""),"Pontuação e notas")}</details><button class="btn" id="ask">Deixar a flor decidir</button>`;
 }
 $("compare").innerHTML=h;
}
function showDialog(id){$(id).showModal();if(!history.state?.dialog)history.pushState({dialog:true},"")}
function open(p){
 returnTo=null;
 isNew=!p;draft=p?structuredClone(p):clean({name:"x",color:COLORS[list.length%COLORS.length][0]});if(isNew)draft.name="";
 $("name").value=draft.name;$("met").value=draft.met;$("status").value=draft.status;
 $("del").hidden=isNew;$("del").textContent="Excluir";
 $("prosText").value=$("consText").value="";$("prosW").value=$("consW").value="1";
 document.querySelectorAll("#colors input").forEach(i=>i.checked=i.value===draft.color);
 CRIT.forEach(([k])=>$("r-"+k).value=draft.r[k]);
 $("name").removeAttribute("aria-invalid");preview();items("pros");items("cons");original=JSON.stringify(draft);showDialog("editor");$("editor").scrollTop=0;
}
const unsaved=()=>original!==null&&(JSON.stringify(draft)!==original||!!$("prosText").value.trim()||!!$("consText").value.trim());
function leaveEditor(){
 if(!unsaved()){$("editor").close();return}
 $("unsavedText").textContent="O que você mudou em "+(draft.name.trim()||"nova flor")+" será perdido.";$("unsaved").close();$("unsaved").showModal();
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
$("garden").onclick=$("compostList").onclick=$("feed").onclick=e=>{const b=e.target.closest("[data-id]");if(b)openCard(list.find(p=>p.id===b.dataset.id))};
$("news").onclick=()=>location.hash="pitacos";
const cardNav=$("nav").cloneNode(true);cardNav.removeAttribute("id");cardNav.hidden=false;$("card").append(cardNav);
cardNav.onclick=e=>{const a=e.target.closest("[data-go]");if(a&&a.dataset.go===view){e.preventDefault();$("card").close()}};
$("editor").addEventListener("close",()=>{
 // O navegador pode fechar à força numa segunda tentativa seguida de Esc ou voltar.
 if(unsaved()){showDialog("editor");leaveEditor();return}
 const p=list.find(q=>q.id===returnTo);returnTo=null;if(p)openCard(p)});
const DIALOGS=["card","editor","oracle"];
document.querySelectorAll("[data-back]").forEach(b=>b.onclick=()=>b.closest("dialog")===$("editor")?leaveEditor():b.closest("dialog").close());
$("card").addEventListener("click",e=>{if(e.target===$("card"))$("card").close()});
DIALOGS.forEach(d=>$(d).addEventListener("close",()=>{if(!DIALOGS.some(x=>$(x).open)&&history.state?.dialog)history.back()}));
addEventListener("popstate",()=>{
 if($("editor").open&&unsaved()){history.pushState({dialog:true},"");if($("unsaved").open)$("unsaved").close();else leaveEditor();return}
 if(!history.state?.dialog)DIALOGS.forEach(d=>{if($(d).open)$(d).close()})});
addEventListener("hashchange",()=>{if(!$("main").hidden)go(true)});
$("form").addEventListener("input",e=>{const t=e.target;if(t.dataset.r)draft.r[t.dataset.r]=+t.value;else if(t.name==="color")draft.color=t.value;else if(["name","met","status"].includes(t.id))draft[t.id]=t.value;else return;preview()});
$("form").addEventListener("click",e=>{const t=e.target;if(t.dataset.add){add(t.dataset.add);$(t.dataset.add+"Text").focus()}else if(t.dataset.rm){draft[t.dataset.rm].splice(+t.dataset.n,1);items(t.dataset.rm);preview();$(t.dataset.rm+"Text").focus()}});
["pros","cons"].forEach(k=>$(k+"Text").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();add(k)}}));
$("form").onsubmit=async e=>{e.preventDefault();add("pros");add("cons");
 if(!draft.name.trim()){$("name").setAttribute("aria-invalid","true");$("name").focus();toastIn("Dê um nome ou apelido para salvar.");return}
 $("submit").disabled=true;
 try{const p=(await api("PUT","suitors/"+draft.id,draft)).suitor;put([p]);returnTo=original=null;$("editor").close();render();toast(p.name+(isNew?" entrou no jardim.":": alterações salvas."))}
 catch(x){toastIn(x.message)}finally{$("submit").disabled=false}};
function toastIn(m){$("edScore").textContent=m;$("editor").scrollTop=0}
$("cancel").onclick=leaveEditor;
$("keepEditing").onclick=()=>$("unsaved").close();
$("discard").onclick=()=>{original=null;$("unsaved").close();$("editor").close()};
$("editor").addEventListener("cancel",e=>{if(unsaved()){e.preventDefault();leaveEditor()}});
addEventListener("beforeunload",e=>{if($("editor").open&&unsaved())e.preventDefault()});
$("del").onclick=async()=>{if($("del").textContent==="Excluir"){$("del").textContent="Excluir de vez?";return}$("del").disabled=true;
 try{await api("DELETE","suitors/"+draft.id);list=list.filter(p=>p.id!==draft.id);advices=advices.filter(x=>x.suitorId!==draft.id);returnTo=original=null;$("editor").close();render();toast(draft.name+" foi excluído do jardim.")}
 catch(x){toastIn(x.message)}finally{$("del").disabled=false}};
$("compare").addEventListener("change",e=>{if(e.target.type!=="checkbox")return;const id=e.target.value;picked=(picked||[]).filter(x=>x!==id&&list.some(p=>p.id===x&&p.status!=="fora"));if(e.target.checked)picked.push(id);renderCompare(active());const f=document.querySelector(`#compare input[value="${id}"]`);if(f)f.focus()});
$("compare").addEventListener("click",e=>{const b=e.target.closest("[data-id]");if(b)return openCard(list.find(p=>p.id===b.dataset.id));if(e.target.id!=="ask")return;names=active().filter(p=>picked.includes(p.id)).map(p=>p.name);petals=8+Math.floor(Math.random()*6);turn=Math.floor(Math.random()*names.length);$("say").textContent="Pense com carinho…";$("pluck").hidden=false;drawOracle();showDialog("oracle")});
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
  $("nav").hidden=$("main").hidden=$("foot").hidden=false;go(false);
 }catch(e){if(e.status===401)$("guest").hidden=false;else{$("failedText").textContent=e.message;$("failed").hidden=false}}
}
async function refresh(){
 if(document.hidden||$("main").hidden||document.querySelector("dialog[open]"))return;
 try{const d=await request("GET","suitors");if(document.querySelector("dialog[open]"))return;({suitors:list,advices,counselors}=d);const before=shown;readFeed();before.forEach(k=>shown.add(k));render()}catch(e){}
}
document.addEventListener("visibilitychange",refresh);
start();
