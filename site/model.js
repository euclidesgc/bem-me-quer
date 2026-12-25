export const CRIT=[["quimica","Química"],["humor","Bom humor"],["carinho","Carinho"],["conversa","Conversa"],["responsa","Responsabilidade"]];
export const STATUS=[["olho","Só de olho"],["papo","Conversando"],["saindo","Saindo juntos"],["fora","Dispensado"]];
export const COLORS=[["#c2185b","Rosa"],["#7b2fbe","Violeta"],["#e8432e","Vermelha"],["#ffffff","Branca"],["#1f6fd1","Azul"]];
export const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
export function clean(p){
 if(!p||typeof p!=="object"||typeof p.name!=="string"||!p.name.trim())return null;
 const items=a=>(Array.isArray(a)?a:[]).filter(i=>i&&typeof i.t==="string"&&i.t.trim()).slice(0,60).map(i=>({t:i.t.slice(0,90),w:clamp(Math.round(+i.w)||1,1,3)}));
 const n=v=>Number.isFinite(+v)?clamp(Math.round(+v),0,5):3;
 return{id:typeof p.id==="string"&&/^[\w-]{1,40}$/.test(p.id)?p.id:uid(),name:p.name.trim().slice(0,40),met:String(p.met||"").slice(0,80),status:STATUS.some(s=>s[0]===p.status)?p.status:"olho",color:COLORS.some(c=>c[0]===p.color)?p.color:COLORS[0][0],r:Object.fromEntries(CRIT.map(([k])=>[k,n(p.r&&p.r[k])])),pros:items(p.pros),cons:items(p.cons)};
}
