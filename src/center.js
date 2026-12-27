'use strict';
// Uses the current authenticated session. No polling, SMS storage or long-lived credentials.
function createF50Center({api,app,modal,inside,openModal,esc,fmtBytes,icon,mergedClients,toast}) {
  const tools = {
    messages:['短信收件箱','logs','按需读取'],
    temp:['温度曲线','traffic','本次连接'],
    usage:['设备用量','device','上传与下载'],
    ad:['广告过滤','shield','AdGuard Home'],
    remote:['异地组网','nodes','Tailscale'],
    wifi:['无线接入','wifi','热点与接收'],
    vault:['随身空间','vault','文件与照片'],
    summary:['服务检查','tests','检测运行状态']
  };
  let points=[], ticket=0;
  const panel=()=>`<article class="centerCard"><div class="spread"><h3>${icon('home')}随身中心</h3><small>F50 · 本机管理</small></div>
    <div class="centerTiles">${Object.entries(tools).map(([key,[title,ico,sub]])=>`<button ${key==='vault'?'data-do':'data-center'}="${key}">${icon(ico)}<span>${title}<small>${sub}</small></span></button>`).join('')}</div></article>`;
  function sample(info) {
    const c=info?.temps?.soc ?? info?.temps?.hottest;
    if (c==null || !Number.isFinite(+c) || info.generic) return;
    if (points.length && Date.now()-points.at(-1)[0]<5000) return;
    points.push([Date.now(),+c]);
    if(points.length>360)points.shift();
  }
  const row=(k,v)=>`<div class="pair"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
  const button=(key,t,disabled=false)=>`<button type="button" class="accent" data-task="${key}" ${disabled?'disabled':''}>${esc(t)}</button>`;
  function heat(){
    if(!points.length)return '<p>等待下一次温度读数。</p>';
    const list=points.map(p=>p[1]), lo=Math.min(...list),hi=Math.max(...list);
    const time=ms=>new Date(ms).toLocaleTimeString([],{hour12:false});
    const span=Math.max(1,points.at(-1)[0]-points[0][0]);
    const data=points.map(([t,c])=>[6+308*(t-points[0][0])/span,92-80*(c-lo+1)/(hi-lo+2)]);
    return `<h2>${list.at(-1).toFixed(1)} °C</h2><svg class="miniTemp" viewBox="0 0 320 108" aria-label="芯片温度">
      <path d="M6 15H314M6 54H314M6 93H314" stroke="var(--edge)"/>
      <polyline points="${data.map(a=>a.join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="2.5"/>
      <circle cx="${data.at(-1)[0]}" cy="${data.at(-1)[1]}" r="4" fill="currentColor"/></svg>
      <div class="spread"><small>${time(points[0][0])}</small><small>${time(points.at(-1)[0])}</small></div>
      ${row('最低 / 最高',lo.toFixed(1)+' / '+hi.toFixed(1)+' °C')}<p>复用前台设备读数，保留最近 ${points.length} 个样本。切换设备后清空。</p>`;
  }
  function usage(r){
    const {columns,data}=r.usage||{};
    if(!Array.isArray(columns)||!Array.isArray(data))throw Error('流量数据库尚未就绪');
    const indices=['mac','rx_bytes','tx_bytes'].map(k=>columns.indexOf(k));
    if(indices.includes(-1))throw Error('当前 nlbwmon 的数据格式不兼容');
    const devices=mergedClients(),[m,rx,tx]=indices;
    return `<p>当前统计周期 · 按设备累计，系统重启后重新统计。与运营商计费可能有差异。</p>`+
      (data.slice().sort((a,b)=>(+b[rx]+ +b[tx])-(+a[rx]+ +a[tx])).map(a=>{
        const mac=String(a[m]).toLowerCase(), name=devices.find(c=>c.mac===mac)?.host||mac;
        return row(name,'↓ '+fmtBytes(+a[rx])+'　↑ '+fmtBytes(+a[tx]));
      }).join('')||'<p>暂无流量记录。</p>');
  }
  async function show(key, value={}) {
    if(!api.state.connected){toast('请先登录 F50');return;}
    const epoch=app.epoch, owner=api.state, seq=++ticket;
    const title=tools[key]?.[0]||'短信详情';
    openModal(title,'<p>读取设备中…</p>');
    const active=()=>seq===ticket && app.epoch===epoch && owner===api.state && owner.connected && modal.open && inside.contains(anchor);
    const anchor=inside.firstElementChild;
    let view;
    try{
      const r=key==='temp'?{}:await api.center(key,value);
      if(!active())return;
      if(r.error)throw Error('设备暂时无法读取该功能');
      switch(key){
        case 'temp': view=heat();break;
        case 'messages': {
          if(!Array.isArray(r.msgs))throw Error('短信服务暂不可用');
          const page=Number(r.page)||1,pages=Math.max(1,Number(r.pages)||1);
          view=`<p>共 ${Number(r.total)||0} 条 · 未读 ${Number(r.unread)||0} 条</p>`+
            (r.msgs.map(m=>`<button class="smsItem" data-task="msg-${Number(m.id)}"><b>${esc(m.peer)}</b><small>${esc(m.time)}</small>${esc(m.preview)}</button>`).join('')||'<p>收件箱为空</p>')+
            `<div class="spread">${button('page-'+(page-1),'上一页',page<=1)}${page} / ${pages}${button('page-'+(page+1),'下一页',page>=pages)}</div>`;
          value.page=page;break;
        }
        case 'message': view=`<p class="smsText">${esc(r.ok?r.text:'暂时无法读取短信')}</p>${button('page-'+value.page,'返回收件箱')}`;break;
        case 'usage': view=usage(r);break;
        case 'summary': view=[['ad','AdGuard Home'],['usage','分设备统计'],['remote','Tailscale'],['vault','随身空间'],['guard','热点保护']].map(([k,t])=>row(t,r[k]?'运行中':'未运行')).join('')+row('USB 管理连接',r.usb?'已确认':'未确认')+row('移动网络出口',r.cell?'已检测到':'未检测到');break;
        case 'ad': {
          const a=r.status,s=r.stats;
          view=row('过滤保护',a.protection_enabled?'已开启':'已暂停')+row('DNS 查询',s.num_dns_queries??'—')+row('拦截次数',s.num_blocked_filtering??'—')+
            `<p>统计仅覆盖经过 AdGuard Home 的请求。使用独立 DNS 的应用可能绕过过滤。</p>${button(a.protection_enabled?'adOff':'adOn',a.protection_enabled?'暂停过滤':'恢复过滤')}
              <form id="domainForm"><label>允许访问的域名<input name="domain" placeholder="example.com" maxlength="253" required></label><button class="primary">加入白名单</button></form>`+
            (r.allow||[]).map((d,i)=>row(d,'')+button('del-'+i,'移除 '+d)).join('');
          break;
        }
        case 'remote': {
          view=row('当前状态',r.running?(r.online?'在线':'等待连接'):'已停止')+row('组网地址',r.ip||'—')+
            `<p>仅按需启动，不接管本机 DNS，不发布子网或出口。首次使用需要在浏览器授权。</p>`+
            (r.running?button('tsOff','停止组网'):button('tsOn','启动并登录'))+
            (r.running&&!r.online?button('reload','刷新登录状态'):'');
          if(/^https:\/\/login\.tailscale\.com\/[A-Za-z0-9_/-]+$/.test(r.url||''))view+=`<p>复制到浏览器登录，请勿分享</p><input class="authUrl" readonly value="${esc(r.url)}">`;
          break;
        }
        case 'wifi': {
          view=row('当前模式',r.station?'Wi-Fi 接收':r.pending?'等待重启':'热点模式')+row('USB 管理',r.usb?'已确认':'未确认')+
            `<p>单无线模块，不能同时收发热点。接收模式仅供 USB 使用，重启或拔掉 USB 后恢复热点。</p>`;
          if(r.pending) view+=button('cancelJoin','取消下次接入')+'<p>要继续，请在快捷控制中手动重启 F50。</p>';
          else if(r.station) view+=row('上级网络',r.ssid||'连接中')+button('leave','恢复热点');
          else if(!r.usb||!r.ready) view+='<p>需要 USB 直连、热点保护和兼容的无线驱动。条件不足，已锁定切换。</p>';
          else view+=`<form id="joinForm"><label>Wi-Fi 名称<input name="ssid" autocomplete="off" maxlength="32" required></label>
            <label>WPA2 密码<input name="psk" type="password" autocomplete="new-password" minlength="8" maxlength="63" required></label>
            <p>仅填入信任的私人网络。下次启动尝试一次，失败会退回热点。</p><button class="primary">安排下次启动接入</button></form>`;
          break;
        }
        default:return;
      }
      if(!active())return;
      anchor.outerHTML=`<div class="centerView">${view}</div>`;
      const box=inside.firstElementChild;
      const live=()=>box.isConnected&&seq===ticket&&modal.open&&owner===api.state&&epoch===app.epoch;
      async function apply(op,args={}){
        if(!live()||box.inert)return;
        box.inert=true;
        try{
          await api.center(op,args);
          if(live())await show(key);
        }catch(e){if(live()){box.inert=false;toast(e.message);}}
      }
      box.onclick=e=>{
        const t=e.target.closest('[data-task]')?.dataset.task;
        if(!t||!live())return;
        if(t.startsWith('page-'))return show('messages',{page:Number(t.slice(5))});
        if(t.startsWith('msg-'))return show('message',{id:Number(t.slice(4)),page:value.page});
        if(t.startsWith('del-'))return apply('denyRemove',{domain:r.allow[Number(t.slice(4))]});
        if(t==='reload')return show(key);
        apply(t);
      };
      const form=box.querySelector('form');
      if(form)form.onsubmit=e=>{
        e.preventDefault();
        const args=Object.fromEntries(new FormData(form));form.reset();
        apply(key==='wifi'?'join':'allow',args);
      };
      box.querySelector('.authUrl')?.addEventListener('click',e=>e.target.select());
    }catch(e){if(active())anchor.textContent=e.message||'请检查设备连接';}
  }
  return {panel,sample,show,clear(){ticket++;points=[];}};
}
