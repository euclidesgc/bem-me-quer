import{CRIT}from"./model.js";
import{esc,score,pts,statusName,flower,request,STANCES}from"./view.js";
const $=id=>document.getElementById(id),headers={authorization:"Bearer "+location.hash.slice(1)};
let toastT;
function toast(m){$("toast").textContent=m;$("toast").hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>$("toast").hidden=true,3500)}
const bullets=a=>a.length?`<ul class="plain">${[...a].sort((x,y)=>y.w-x.w).map(i=>`<li>${esc(i.t)}</li>`).join("")}</ul>`:"<p style=\"margin:0\">Nenhum ainda</p>";
function card(p,mine){
 const option=(v,c)=>`<label><input type="radio" name="stance" value="${v}" required ${mine&&mine.stance===v?"checked":""}><span class="${c}">${STANCES[v]}</span></label>`;
 return`<article class="advise"><header>${flower(p,score(p))}<div><h2>${esc(p.name)}</h2>${pts(score(p))}, ${statusName(p).toLowerCase()}</div></header>
 <div class="two"><div><h3>Prós</h3>${bullets(p.pros)}</div><div><h3>Contras</h3>${bullets(p.cons)}</div><div><h3>Notas</h3>${CRIT.map(([k,t])=>`${t}: ${p.r[k]} de 5`).join("<br>")}</div></div>
 <form data-id="${p.id}"><fieldset><legend>Seu pitaco</legend><div class="stance">${option("bem","yes")}${option("mal","no")}</div>
 <label class="field">Por quê? (opcional)<textarea name="text" maxlength="280">${esc(mine?mine.text:"")}</textarea></label></fieldset>
 <button class="btn" style="margin-top:.9rem">${mine?"Atualizar pitaco":"Enviar pitaco"}</button></form></article>`;
}
$("list").addEventListener("submit",async e=>{e.preventDefault();const f=e.target,b=f.querySelector("button");b.disabled=true;
 try{await request("PUT","advice/"+f.dataset.id,{stance:f.stance.value,text:f.text.value},headers);b.textContent="Atualizar pitaco";toast("Pitaco enviado. Dá para mudar quando quiser.")}
 catch(x){toast(x.message)}finally{b.disabled=false}});
try{
 const d=await request("GET","advice",undefined,headers),mine=new Map(d.advices.map(x=>[x.suitorId,x]));
 $("hello").textContent=d.counselor+", "+d.owner+(d.suitors.length?" quer o seu pitaco. Só "+d.owner+" vai ler o que você escrever.":" ainda não plantou ninguém. Volte a este link mais tarde.");
 $("list").innerHTML=d.suitors.map(p=>card(p,mine.get(p.id))).join("");$("main").hidden=!d.suitors.length;
}catch(e){$("hello").textContent=e.message}
addEventListener("hashchange",()=>location.reload());
