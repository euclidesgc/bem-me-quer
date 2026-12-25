import{CRIT,STATUS,clamp}from"./model.js";
export const esc=s=>String(s).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const sum=a=>a.reduce((s,i)=>s+i.w,0);
const base=p=>CRIT.reduce((s,[k])=>s+p.r[k],0)/(CRIT.length*5)*100;
export const score=p=>Math.round(clamp(base(p)+3*sum(p.pros)-3*sum(p.cons),0,100));
export const pts=n=>n+(n===1?" ponto":" pontos");
export const statusName=p=>STATUS.find(s=>s[0]===p.status)[1];
export function flower(p,label){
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
export async function request(method,path,body,headers={}){
 let r;
 try{r=await fetch("/api/"+path,{method,headers:body?{...headers,"content-type":"application/json"}:headers,body:body&&JSON.stringify(body)})}
 catch(e){throw new Error("Sem conexão com o jardim. Confira a internet e tente de novo.")}
 const d=await r.json().catch(()=>null);
 if(r.ok)return d;
 const err=new Error(d&&d.error||"O jardim não respondeu. Tente de novo.");err.status=r.status;throw err;
}
export const STANCES={bem:"Bem-me-quer",mal:"Mal-me-quer"};
