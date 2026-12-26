
const NodeTools=(()=>{
const L={hk:'香港',tw:'台湾',mo:'澳门',jp:'日本',kr:'韩国',sg:'新加坡',us:'美国',ca:'加拿大',gb:'英国',de:'德国',fr:'法国',nl:'荷兰',ru:'俄罗斯',au:'澳大利亚',in:'印度',my:'马来西亚',th:'泰国',vn:'越南',ph:'菲律宾',id:'印度尼西亚',tr:'土耳其',it:'意大利',es:'西班牙',ch:'瑞士',br:'巴西',ae:'阿联酋',eu:'欧洲',gl:'其他'};
const P=['hk','tw','mo','jp','sg','kr','us','gb','de','fr','nl','ca','au','my','th','vn','ph','id','in','ru','tr','eu'];
const PI=new Map(P.map((c,i)=>[c,i]));
const K=[
['hk',/香港|hong\s*kong/i,['hk','hkg']],
['tw',/台湾|台灣|台北|高雄|taiwan|taipei/i,['tw','tpe']],
['mo',/澳门|澳門|macao|macau/i,['mo','mfm']],
['jp',/日本|东京|東京|大阪|japan|tokyo|osaka/i,['jp','jpn','nrt','kix']],
['kr',/韩国|韓國|首尔|首爾|korea|seoul/i,['kr','kor','icn']],
['sg',/新加坡|狮城|singapore/i,['sg','sgp','sin']],
['us',/美国|美國|洛杉矶|硅谷|圣何塞|西雅图|纽约|united\s*states|america|los\s*angeles|san\s*jose|seattle|new\s*york/i,['us','usa','lax','sjc','nyc','sea']],
['gb',/英国|英國|伦敦|倫敦|united\s*kingdom|britain|london/i,['gb','uk','lhr']],
['de',/德国|德國|法兰克福|柏林|germany|frankfurt|berlin/i,['de','deu','fra']],
['fr',/法国|法國|巴黎|france|paris/i,['fr','cdg']],
['nl',/荷兰|荷蘭|阿姆斯特丹|netherlands|amsterdam/i,['nl','ams']],
['ca',/加拿大|多伦多|温哥华|canada|toronto|vancouver/i,['ca','can','yyz','yvr']],
['au',/澳大利亚|澳洲|悉尼|墨尔本|australia|sydney|melbourne/i,['au','aus','syd']],
['ru',/俄罗斯|俄羅斯|莫斯科|russia|moscow/i,['ru','rus','svo']],
['my',/马来西亚|吉隆坡|malaysia|kuala\s*lumpur/i,['my','kul']],
['th',/泰国|泰國|曼谷|thailand|bangkok/i,['th','bkk']],
['vn',/越南|胡志明|河内|vietnam|hanoi/i,['vn','sgn','han']],
['ph',/菲律宾|马尼拉|philippines|manila/i,['ph','mnl']],
['id',/印尼|印度尼西亚|雅加达|indonesia|jakarta/i,['id','cgk']],
['in',/印度|孟买|新德里|india|mumbai|delhi/i,['in','bom','del']],
['tr',/土耳其|伊斯坦布尔|turkey|istanbul/i,['tr','ist']],
['it',/意大利|米兰|罗马|italy|milan|rome/i,['it','mxp']],
['es',/西班牙|马德里|spain|madrid/i,['es','mad']],
['ch',/瑞士|苏黎世|switzerland|zurich/i,['ch','zrh']],
['br',/巴西|圣保罗|brazil|sao\s*paulo/i,['br','gru']],
['ae',/阿联酋|迪拜|dubai/i,['ae','dxb']],
['eu',/欧洲|歐洲|europe/i,['eu']]
];
let dn;
try{dn=typeof Intl!=='undefined'&&Intl.DisplayNames?new Intl.DisplayNames(['zh-Hans'],{type:'region'}):null;}catch{}
const rank=c=>c==='gl'?1e9:(PI.has(c)?PI.get(c):P.length);
const code=name=>{
const s=String(name||'');
const f=s.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
if(f){const a=[...f[0]];return String.fromCharCode(a[0].codePointAt(0)-0x1F1E6+97,a[1].codePointAt(0)-0x1F1E6+97);}
for(const[c,re]of K)if(re.test(s))return c;
const t=' '+s.toLowerCase().replace(/[^a-z]+/g,' ')+' ';
for(const[c,,xs]of K)if(xs.some(x=>t.includes(' '+x+' ')))return c;
return'gl';
};
const label=c=>{
const k=String(c||'gl').toLowerCase();
if(L[k])return L[k];
if(dn&&/^[a-z]{2}$/.test(k))try{const n=dn.of(k.toUpperCase());if(n&&n.toUpperCase()!==k.toUpperCase())return n;}catch{}
return L[k]||k.toUpperCase();
};
const regions=nodes=>{
const m=new Map();
for(const n of nodes||[]){const c=String(n?.code||'gl').toLowerCase();m.set(c,(m.get(c)||0)+1);}
return[...m.entries()].map(([c,count])=>({code:c,label:label(c),count}))
.sort((a,b)=>rank(a.code)-rank(b.code)||b.count-a.count||a.code.localeCompare(b.code));
};
const sort=(nodes,lat,order='default')=>{
const arr=(nodes||[]).slice();
if(order==='default'||!arr.length)return arr;
const ms=n=>{const v=lat instanceof Map?lat.get(n?.id):null;return v&&!v.busy&&typeof v.ms==='number'&&Number.isFinite(v.ms)&&v.ms>=0?v.ms:null;};
return arr.map((n,i)=>({n,i,v:ms(n),c:String(n?.code||'gl').toLowerCase()})).sort((a,b)=>{
if(order==='region')return rank(a.c)-rank(b.c)||a.c.localeCompare(b.c)||a.i-b.i;
const ah=a.v!==null,bh=b.v!==null;
if(ah!==bh)return ah?-1:1;
if(ah)return(order==='desc'?b.v-a.v:a.v-b.v)||a.i-b.i;
return a.i-b.i;
}).map(x=>x.n);
};
return{code,label,regions,sort};
})();
