function bindPlayer(dialog){
  const $=s=>dialog.querySelector(s),v=$('video'),h=$('h2'),cb=$('[data-close]'),rb=$('[data-resume]'),hp=$('[data-hint]'),mem=new Map(),K='nas_p:';
  let ac,cur='',last=0;
  const on=(t,e,f,x)=>t?.addEventListener(e,f,x);
  const fmt=s=>`${s/60|0}:${String(s%60|0).padStart(2,'0')}`;
  const say=m=>{if(hp)hp.textContent=m;};
  const hide=()=>{if(rb)rb.hidden=true;};
  const get=p=>{try{return +localStorage.getItem(K+p)||0;}catch{return mem.get(p)||0;}};
  const set=(p,t)=>{
    if(!p)return;
    const dur=v.duration;
    if(t<5||(dur>0&&Number.isFinite(dur)&&dur-t<10)){mem.delete(p);try{localStorage.removeItem(K+p);}catch{}}
    else{mem.set(p,t);try{localStorage.setItem(K+p,t|0);}catch{}}
  };
  const save=()=>{if(cur&&v.currentTime>0)set(cur,v.currentTime);};
  const stop=()=>{
    save();ac?.abort();ac=null;cur='';
    v.pause();v.removeAttribute('src');v.load();hide();
    if(dialog.open)dialog.close?dialog.close():dialog.removeAttribute('open');
  };
  on(cb,'click',stop);
  on(dialog,'cancel',e=>{e.preventDefault();stop();});
  return(path,url)=>{
    stop();cur=path||'';last=0;ac=new AbortController();
    const o={signal:ac.signal},pos=get(cur);
    if(h)h.textContent=cur.split(/[/\\]/).pop()||cur;
    say('');hide();
    if(pos>=5&&rb){
      rb.textContent=`续播 ${fmt(pos)}`;rb.hidden=false;
      on(rb,'click',()=>{
        const go=()=>{v.currentTime=pos;v.play?.().catch(()=>{});};
        v.readyState>0?go():on(v,'loadedmetadata',go,{once:true,...o});
        hide();
      },o);
    }
    on(v,'timeupdate',()=>{const n=Date.now();if(n-last>=1e4){last=n;save();}},o);
    on(v,'ended',()=>{set(cur,0);hide();},o);
    on(v,'error',()=>{say('无法播放此格式或连接中断，可下载后用本地播放器打开。');hide();},o);
    on(document,'visibilitychange',()=>{if(document.hidden)save();},o);
    on(window,'pagehide',save,o);
    v.src=url||'';v.load();
    dialog.showModal?dialog.showModal():dialog.setAttribute('open','');
    v.play?.().catch(()=>say('请点击播放开始'));
  };
}
