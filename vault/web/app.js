'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const demo=location.hostname==='127.0.0.1', play=bindPlayer($('#player'));
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const fmt=n=>{let i=0;while(n>=1024&&i<4){n/=1024;i++}return n.toFixed(i?1:0)+' '+['B','KiB','MiB','GiB','TiB'][i]};
const url=(kind,path)=>'/'+kind+'?path='+encodeURIComponent(path);
const full=name=>dir?dir+'/'+name:name;
let page='files',dir='',items=[],counter=0,timer,uploading;
function toast(t){const box=$('#toast');box.textContent=t;box.hidden=false;clearTimeout(timer);timer=setTimeout(()=>box.hidden=true,3400)}
function login(){counter++;$('#login').hidden=false;$('main').hidden=$('#logout').hidden=true}
async function api(p,body,blob){
 const r=await fetch(p,body==null?{}:{method:'POST',headers:{'X-F50':'1'},body});
 if(r.status===401){login();if(p.startsWith('/list')&&body==null)throw Error('请输入存储访问码');}
 if(!r.ok)throw Error((await r.text()).trim()||'连接失败');
 return blob?r.blob():r.json()
}
const task=fn=>async(...args)=>{try{await fn(...args)}catch(e){toast(e.message||'网络连接中断')}};
const btn=(text,fn,cls)=>{const b=node('button',text,cls);b.type='button';b.onclick=task(fn);return b};
const link=(text,href)=>{const a=node('a',text);a.href=href;a.download='';return a};
function promptFor(title,hint,type='',label='确认'){
 const d=$('#action'),f=$('#ask'),inp=f.elements.value;
 $('#action h2').textContent=title;$('#action p').textContent=hint;
 inp.hidden=!type;inp.type=type||'text';inp.value='';inp.required=!!type;
 inp.minLength=type==='password'?10:1;inp.placeholder=type==='password'?'独立备份密码，至少 10 位':'文件夹名称';
 $('#ask .primary').textContent=label;
 d.showModal();
 return new Promise(resolve=>{
  $('#dismiss').onclick=()=>d.close();
  d.onclose=()=>{inp.value='';resolve(null)};
  f.onsubmit=e=>{e.preventDefault();resolve(type?inp.value:true);d.close()};
 })
}
function entry(parent,name,desc,kind,open){
 const e=node('div',null,'entry'),wrap=node('div'),icon=node('span',null,'icon '+kind);
 const shapes={folder:'M3 6h7l2 2h9v12H3z M3 10h18',movie:'M3 5h18v14H3z M10 9l5 3-5 3Z',file:'M6 3h8l4 4v14H6z M9 12h6m-6 4h5',job:'M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4',lock:'M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4 M12 14v3'};
 icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+shapes[kind]+'"/></svg>';
 wrap.append(open?btn(name,open,'open'):node('b',name),node('small',desc));
 e.append(icon,wrap);parent.append(e);return e
}
function disk(d){
 $('#kind').textContent=demo?'本机体验 · 电脑磁盘':'存储卡 · '+d.Format;
 $('#free').textContent=fmt(d.Free)+' 可用';
 $('#used').textContent='已用 '+fmt(d.Total-d.Free)+'  /  共 '+fmt(d.Total);
 $('#disk progress').value=d.Total?100*(1-d.Free/d.Total):0
}
function openDir(n){dir=n;$('#query').value='';return show('files')}
function renderFiles(){
 const a=$('#items'),crumb=$('#crumb'),sort=$('#sort').value,q=$('#query').value.trim().toLowerCase();
 crumb.replaceChildren(btn('全部文件',()=>openDir('')));
 if(dir)dir.split('/').forEach((d,i,all)=>crumb.append(' / ',btn(d,()=>openDir(all.slice(0,i+1).join('/')))));
 a.replaceChildren();
 const list=items.filter(x=>x.Name.toLowerCase().includes(q)).sort((a,b)=>Number(b.Dir)-Number(a.Dir)||(sort==='Name'?a.Name.localeCompare(b.Name,'zh'):b[sort]-a[sort]));
 if(!list.length)a.append(node('p',q?'没有匹配的文件':'文件夹为空，点上传添加文件。'));
 for(const x of list){
  const p=full(x.Name),isVideo=/\.(mp4|m4v|mov|mkv|webm|avi|ts)$/i.test(p);
  const row=entry(a,x.Name,(x.Dir?'文件夹':fmt(x.Size))+' · '+new Date(x.Time*1000).toLocaleDateString(),x.Dir?'folder':isVideo?'movie':'file',x.Dir?()=>openDir(p):isVideo?()=>watch(p):null);
  if(!x.Dir)row.append(link('下载',url('file',p)));
  if(!['影视','离线下载'].includes(p))row.append(btn('删除',async()=>{
   if(await promptFor('确认删除？',p+'\n删除后不能撤销，仅可删除文件或空目录。','','删除')){await api(url('remove',p),'');await show('files')}
  },'remove'))
 }
}
function watch(p){$('#downloadVideo').href=url('file',p);play(p,url('file',p)+'&play=1')}
async function refreshJobs(){
 const jobs=await api('/jobs');if(page!=='jobs')return;
 const list=$('#tasks');list.replaceChildren();
 if(!jobs.length)list.append(node('p','还没有任务。下载成功后，文件会出现在「离线下载」目录。'));
 for(const j of jobs){
  const row=entry(list,j.name,j.state+' · '+fmt(j.size)+(j.total>0?' / '+fmt(j.total):''),'job');
  if(['正在连接','下载中'].includes(j.state)){
   const bar=node('progress');if(j.total>0){bar.max=j.total;bar.value=j.size}
   row.children[1].append(bar);row.append(btn('取消',()=>api('/cancel?id='+j.id,'')))
  }
 }
}
async function show(id){
 const seq=++counter;
 const data=await api(url('list',id==='files'?dir:''));
 if(seq!==counter)return;
 page=id;disk(data.disk);$('#login').hidden=true;$('main').hidden=false;$('#logout').hidden=demo;
 $$('nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.page===id?'page':'false'));
 $$('.panel:not(#login)').forEach(e=>e.hidden=e.id!==id);
 if(id==='files'){items=data.items;renderFiles()}
 if(id==='media'){
  const list=$('#videos');list.replaceChildren(node('p','正在查找视频…'));
  const results=await api('/media');if(counter!==seq)return;
  list.replaceChildren();
  if(!results?.length)list.append(node('p','还没有视频。把视频上传到「影视」文件夹即可。'));
  for(const x of results||[]){
   const row=entry(list,x.Name.split('/').pop(),fmt(x.Size)+' · '+(x.Name.split('/').slice(0,-1).join('/')||'根目录'),'movie',()=>watch(x.Name));
   row.append(btn('播放',()=>watch(x.Name)),link('下载',url('file',x.Name)))
  }
 }
 if(id==='jobs')await refreshJobs();
 if(id==='backups'){
  const history=await api('/backups');if(seq!==counter)return;
  const box=$('#history');box.replaceChildren();
  if(!history.length)box.append(node('p','暂无备份。'));
  for(const x of history.sort((a,b)=>b.Time-a.Time)){
   const row=entry(box,new Date(x.Time*1000).toLocaleString(),fmt(x.Size)+' · 加密存档','lock');
   row.append(link('保存密文',url('encrypted',x.Name)),btn('解密导出',async()=>{
    const pw=await promptFor('导出配置包','解密后的文件可能含有账号和密码，请妥善保存。','password','导出');
    if(!pw)return;
    const a=link('下载',URL.createObjectURL(await api(url('export',x.Name),pw,true)));
    a.download=x.Name+'.tar.gz';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
   }))
  }
 }
}
$('#login').onsubmit=task(async e=>{e.preventDefault();const input=e.target.elements.key;await api('/login',input.value.trim());input.value='';await openDir('')});
$('#logout').onclick=task(async()=>{await api('/logout','');location.reload()});
$('#query').oninput=$('#sort').onchange=renderFiles;
$$('[data-page]').forEach(b=>b.onclick=task(()=>show(b.dataset.page)));
$('#toFiles').onclick=task(()=>openDir('离线下载'));
$('#mkdir').onclick=task(async()=>{const n=await promptFor('新建文件夹','在当前目录创建','text','创建');if(n){await api(url('mkdir',full(n)),'');await show('files')}});
$('#videoDav').onclick=$('#dav').onclick=task(()=>promptFor('无线 U 盘',demo?'体验模式仅支持本机网页传输。部署后可用 WebDAV 客户端连接。':location.origin+'/dav/\n用户名 f50，密码为存储访问码。支持浏览、下载、创建目录和上传新文件。删除请使用网页。验证设备证书后再连接。','','知道了'));
$('#upload').onclick=()=>$('#picker').click();
$('#picker').onchange=task(async e=>{
 const files=[...e.target.files],d=dir; e.target.value='';
 if(!files.length)return;
 $('#transfer').hidden=false;$('#upload').disabled=true;
 try{
  for(const file of files)await new Promise((resolve,reject)=>{
   const x=uploading=new XMLHttpRequest();
   x.open('POST',url('upload',d?d+'/'+file.name:file.name));x.setRequestHeader('X-F50','1');
   $('#transfer span').textContent=file.name;$('#transfer progress').value=0;
   x.upload.onprogress=e=>$('#transfer progress').value=100*e.loaded/(e.total||1);
   x.onload=()=>x.status===200?resolve():reject(Error(x.responseText||'上传失败'));
   x.onerror=x.onabort=()=>reject(Error('上传已中止'));x.send(file);
  });
  toast('已上传 '+files.length+' 个文件')
 } finally {$('#transfer').hidden=true;$('#upload').disabled=false;uploading=null;await show(page)}
});
$('#transfer button').onclick=()=>uploading?.abort();
$('#newJob').onsubmit=task(async e=>{e.preventDefault();await api('/jobs',JSON.stringify(Object.fromEntries(new FormData(e.target))));e.target.reset();await refreshJobs()});
$('#backup').onclick=task(async()=>{
 const pw=await promptFor('新建加密备份','请另设密码，遗忘后无法找回。','password','保存');
 if(!pw)return;
 $('#backup').disabled=true;
 try{await api('/backup',pw);toast('加密备份已创建');await show('backups')}finally{$('#backup').disabled=false}
});
if(demo){$('#backupHint').textContent='本机体验只会生成演示用配置包，不读取路由器。';$('#jobHint').textContent='体验模式使用电脑网络，任务实际下载到体验目录。关闭体验程序会中止任务。';$('#foot').textContent='本机体验 · 未连接 CPE'}
setInterval(()=>{if(page==='jobs'&&!document.hidden&&!$('main').hidden)task(refreshJobs)()},2500);
task(()=>show('files'))();
