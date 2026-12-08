/* ===== Dados vindos do banco ===== */
let CR_ITEMS=[],CR_DECISOES=[];
const PAPEIS={admin:'Admin',socio:'Sócio',colaborador:'Colaborador'};
const RANK={colaborador:1,socio:2,admin:3};
const ABAS=[
  {id:'mapa',view:'mapa-percurso',label:'🗺️ Mapa do Percurso'},
  {id:'orcamento',view:'orcamento',label:'💰 Orçamento'},
  {id:'org',view:'org',label:'👥 Organograma'},
  {id:'mkt',view:'mkt',label:'📣 Marketing'},
  {id:'crono',view:'crono',label:'🗓️ Cronograma'},
];
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let SB=null,ME=null,SECOES={},EQUIPE=[],TAREFAS=[],tkFiltro='todos',appIniciado=false,mapaIniciado=false;

/* ===== Render das abas ===== */
function renderOrcamento(d){
  const br=document.getElementById('branches'),tot=document.getElementById('totals'),lg=document.getElementById('legend');
  br.innerHTML='';tot.innerHTML='';lg.innerHTML='';
  (d.categorias||[]).forEach(c=>br.appendChild(buildBranch(c)));
  (d.totais||[]).forEach(c=>{const el=document.createElement('div');el.className='total-chip'+(c.gold?' gold-chip':'');el.innerHTML=`<div class="total-chip-num">${esc(c.num)}</div><div class="total-chip-label">${esc(c.label)}</div>`;tot.appendChild(el);});
  (d.categorias||[]).forEach((c,i)=>{const li=document.createElement('div');li.className='legend-item';li.innerHTML=`<span class="legend-dot" style="background:${esc(c.color)}"></span>${esc(c.icon)} ${esc(c.title)}`;li.addEventListener('click',()=>{const b=document.querySelectorAll('.branch')[i];b.scrollIntoView({behavior:'smooth',block:'center'});b.classList.add('open');});lg.appendChild(li);});
}
function renderOrg(d){
  const box=document.getElementById('org-tree');box.innerHTML='';
  const top=document.createElement('div');top.style.cssText='display:flex;justify-content:center;margin-bottom:4px;';
  const n=document.createElement('div');n.className='org-node-top';n.innerHTML=`${esc(d.topo&&d.topo.titulo)}<small>${esc(d.topo&&d.topo.sub)}</small>`;top.appendChild(n);box.appendChild(top);
  (d.linhas||[]).forEach((l,i)=>{
    box.appendChild(mkVline());box.appendChild(mkHline());
    const lb=document.createElement('div');lb.className='org-section-label';lb.textContent=l.label;box.appendChild(lb);
    const row=document.createElement('div');row.style.cssText='display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-bottom:4px;';
    (l.cards||[]).forEach(c=>row.appendChild(mkCard(esc(c.name),esc(c.role),esc(c.type),esc(c.cost),c.color)));box.appendChild(row);
  });
}
function renderMkt(d){
  const sum=document.getElementById('mkt-summary'),grid=document.getElementById('mkt-grid');sum.innerHTML='';grid.innerHTML='';
  (d.resumo||[]).forEach(c=>{const el=document.createElement('div');el.className='mkt-sum-chip'+(c.gold?' gold':'');el.innerHTML=`<div class="mkt-sum-num">${esc(c.num)}</div><div class="mkt-sum-label">${esc(c.label)}</div>`;sum.appendChild(el);});
  (d.cards||[]).forEach(m=>{const card=document.createElement('div');card.className='mkt-card';card.innerHTML=`<div class="mkt-card-head"><div class="mkt-card-icon" style="background:${hexAlpha(m.color,0.12)}">${esc(m.icon)}</div><div class="mkt-card-title">${esc(m.title)}</div><div class="mkt-card-budget">${esc(m.budget)}</div></div><div class="mkt-card-body">${(m.items||[]).map(it=>`<div class="mkt-item"><div class="mkt-item-title">${esc(it.title)}</div><div class="mkt-item-desc">${esc(it.desc)}</div>${it.cost?`<div class="mkt-item-cost">${esc(it.cost)}</div>`:''}</div>`).join('')}<div class="mkt-tip">${esc(m.tip)}</div></div>`;grid.appendChild(card);});
}
function renderCrono(d){CR_ITEMS=d.itens||[];CR_DECISOES=d.decisoes||[];buildCrono();}

/* ===== Tarefas (compartilhadas no banco) ===== */
function tkDias(s){const t=new Date();t.setHours(12,0,0,0);return Math.round((new Date(s+'T12:00')-t)/864e5);}
/* Responsável: pessoa com conta (chave = id) ou e-mail liberado ainda sem conta (chave = "convite:<email>") */
let TK_CONVITES=false;
function chaveDe(t){return t.responsavel||(t.responsavel_convite?'convite:'+t.responsavel_convite:'');}
function patchResp(ch){
  if(!ch)return TK_CONVITES?{responsavel:null,responsavel_convite:null}:{responsavel:null};
  if(ch.startsWith('convite:'))return {responsavel:null,responsavel_convite:ch.slice(8)};
  return TK_CONVITES?{responsavel:ch,responsavel_convite:null}:{responsavel:ch};
}
function rotuloPessoa(p){return (p.nome||'Sem nome')+(p.situacao==='convidado'?' (ainda sem conta)':p.situacao==='pendente'?' (pendente)':'');}
function nomeDe(ch){const p=EQUIPE.find(x=>x.chave===ch);return p?(p.nome||'Sem nome'):'';}
function opcoesPessoas(sel){return EQUIPE.map(p=>`<option value="${esc(p.chave)}" ${sel===p.chave?'selected':''}>${esc(rotuloPessoa(p))}</option>`).join('');}
function tkItem(t){
  const lane=CR_LANES[t.area]||{t:t.area,c:'#7B7B9A'},d=tkDias(t.prazo);
  const prazo=d<0?`<span class="due-late">atrasada ${-d} dia${d===-1?'':'s'}</span>`:d===0?`<span class="due-soon">vence hoje</span>`:d<=7?`<span class="due-soon">faltam ${d} dia${d===1?'':'s'}</span>`:`faltam ${d} dias`;
  const podeAtribuir=RANK[ME.papel]>=2;
  const ch=chaveDe(t);
  const sel=podeAtribuir?`<select data-tk="${esc(t.id)}" class="${ch?'':'none'}" aria-label="Responsável por: ${esc(t.titulo)}"><option value="">Responsável…</option>${opcoesPessoas(ch)}</select>`:`<span class="tk-m">${esc(nomeDe(ch)||'Sem responsável')}</span>`;
  return `<li class="tk-item ${t.feita?'done':''}" style="--c:${lane.c}">
    <input type="checkbox" ${t.feita?'checked':''} data-tk="${esc(t.id)}" aria-label="Concluída: ${esc(t.titulo)}">
    <div><div class="tk-t">${esc(t.titulo)}</div><div class="tk-m">${esc(lane.t)} · até ${crFmt(t.prazo)} (${crWk(t.prazo)}) · ${prazo}${podeAtribuir?` · <button class="linkbtn tk-edit" data-tk-edit="${esc(t.id)}">Editar</button>`:''}</div></div>${sel}</li>`;
}
/* Criar / editar / excluir tarefas (sócios e admins) */
let tkEditando=null;
function tkForm(){
  let f=document.getElementById('tk-form');if(f)return f;
  f=document.createElement('form');f.id='tk-form';f.className='tk-form';f.hidden=true;
  f.innerHTML=`<div class="tk-form-h" id="tk-form-h">Nova tarefa</div>
    <div class="tk-form-g">
      <div class="fld tk-f-tit"><label for="tkf-titulo">Tarefa</label><input id="tkf-titulo" required maxlength="160" placeholder="Ex.: Fechar contrato do palco"></div>
      <div class="fld"><label for="tkf-prazo">Prazo</label><input id="tkf-prazo" type="date" required></div>
      <div class="fld"><label for="tkf-area">Área</label><select id="tkf-area">${Object.keys(CR_LANES).map(k=>`<option value="${k}">${esc(CR_LANES[k].t)}</option>`).join('')}</select></div>
      <div class="fld"><label for="tkf-resp">Responsável</label><select id="tkf-resp"></select></div>
    </div>
    <div class="msg" id="tkf-msg" hidden></div>
    <div class="tk-form-a"><button class="btn-pri" type="submit">Salvar</button><button class="btn-s" type="button" data-tkf="cancelar">Cancelar</button><button class="btn-s danger" type="button" data-tkf="excluir" hidden>Excluir tarefa</button></div>`;
  document.querySelector('.tk-head').after(f);
  f.addEventListener('submit',async e=>{e.preventDefault();
    const dados={titulo:f.querySelector('#tkf-titulo').value.trim(),prazo:f.querySelector('#tkf-prazo').value,area:f.querySelector('#tkf-area').value,...patchResp(f.querySelector('#tkf-resp').value),atualizado_por:ME.id};
    if(!dados.titulo||!dados.prazo)return;
    const b=f.querySelector('button[type=submit]');b.disabled=true;
    let r;
    if(tkEditando)r=await SB.from('tarefas').update(dados).eq('id',tkEditando);
    else{const slug=dados.titulo.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-').slice(0,40).replace(/^-|-$/g,'');r=await SB.from('tarefas').insert({id:(slug||'tarefa')+'-'+Date.now().toString(36),...dados});}
    b.disabled=false;
    if(r.error){const m=f.querySelector('#tkf-msg');m.hidden=false;m.className='msg err';m.textContent='Não foi possível salvar: '+r.error.message;return;}
    fecharTkForm();carregarTarefas();});
  f.addEventListener('click',async e=>{const a=e.target.closest('[data-tkf]');if(!a)return;
    if(a.dataset.tkf==='cancelar')fecharTkForm();
    if(a.dataset.tkf==='excluir'){
      if(a.dataset.confirmar!=='1'){a.dataset.confirmar='1';a.textContent='Clique de novo para excluir';return;}
      const {error}=await SB.from('tarefas').delete().eq('id',tkEditando);
      if(error){const m=f.querySelector('#tkf-msg');m.hidden=false;m.className='msg err';m.textContent='Não foi possível excluir: '+error.message;return;}
      fecharTkForm();carregarTarefas();}});
  return f;
}
function abrirTkForm(id){
  const f=tkForm(),t=id&&TAREFAS.find(x=>x.id===id);tkEditando=t?t.id:null;
  f.querySelector('#tk-form-h').textContent=t?'Editar tarefa':'Nova tarefa';
  f.querySelector('#tkf-titulo').value=t?t.titulo:'';
  f.querySelector('#tkf-prazo').value=t?t.prazo:new Date(Date.now()+7*864e5).toISOString().slice(0,10);
  f.querySelector('#tkf-area').value=t?t.area:'oper';
  f.querySelector('#tkf-resp').innerHTML=`<option value="">Sem responsável</option>`+opcoesPessoas(t?chaveDe(t):'');
  const ex=f.querySelector('[data-tkf=excluir]');ex.hidden=!t;ex.dataset.confirmar='';ex.textContent='Excluir tarefa';
  f.querySelector('#tkf-msg').hidden=true;f.hidden=false;f.scrollIntoView({block:'nearest',behavior:'smooth'});f.querySelector('#tkf-titulo').focus();
}
function fecharTkForm(){const f=document.getElementById('tk-form');if(f)f.hidden=true;tkEditando=null;}
document.addEventListener('click',e=>{
  const ed=e.target.closest('[data-tk-edit]');if(ed){abrirTkForm(ed.dataset.tkEdit);return;}
  if(e.target.closest('#tk-nova'))abrirTkForm(null);
});
function buildTarefas(){
  const bate=(t,f)=>f==='todos'||(f==='sem'?!chaveDe(t):chaveDe(t)===f);
  const pass=t=>bate(t,tkFiltro);
  const abertas=TAREFAS.filter(t=>!t.feita),feitas=TAREFAS.filter(t=>t.feita);
  const cnt=f=>abertas.filter(t=>bate(t,f)).length;
  const chips=[['todos','Todos'],[ME.id,'Minhas'],...EQUIPE.filter(p=>p.chave!==ME.id).map(p=>[p.chave,p.nome||'Sem nome']),['sem','Sem responsável']];
  document.getElementById('tk-filters').innerHTML=chips.map(([v,l])=>`<button class="tk-chip" data-f="${esc(v)}" aria-pressed="${tkFiltro===v}">${esc(l)}<b>${cnt(v)}</b></button>`).join('')+(RANK[ME.papel]>=2?`<button class="tk-chip tk-nova" id="tk-nova" type="button">+ Nova tarefa</button>`:'');
  const lista=abertas.filter(pass).sort((a,b)=>a.prazo<b.prazo?-1:1);
  const grupos=[['late','Atrasadas',t=>tkDias(t.prazo)<0],['now','Agora · próximos 7 dias',t=>{const d=tkDias(t.prazo);return d>=0&&d<=7;}],['next','Em seguida · 8 a 30 dias',t=>{const d=tkDias(t.prazo);return d>7&&d<=30;}]];
  let html='';grupos.forEach(([cls,tit,f])=>{const it=lista.filter(f);if(cls==='late'&&!it.length)return;
    html+=`<div class="tk-group ${cls}"><h3>${tit} <b>${it.length}</b></h3>${it.length?`<ul class="tk-list">${it.map(tkItem).join('')}</ul>`:`<div class="tk-empty">Nada aqui${tkFiltro!=='todos'?' para este filtro':''}.</div>`}</div>`;});
  const ff=feitas.filter(pass);
  if(ff.length)html+=`<details class="tk-done" style="grid-column:1/-1"><summary>Concluídas (${ff.length})</summary><ul class="tk-list">${ff.map(tkItem).join('')}</ul></details>`;
  document.getElementById('tk-groups').innerHTML=html;
  const sem=abertas.filter(t=>!chaveDe(t)).length,agora=abertas.filter(t=>tkDias(t.prazo)<=7).length;
  document.getElementById('tk-sub').textContent=`${agora} tarefa${agora===1?'':'s'} para os próximos 7 dias · ${sem} sem responsável · ${feitas.length} concluída${feitas.length===1?'':'s'}`;
}
function tkStatus(t){const el=document.querySelector('.tk-saved');if(el)el.textContent=t;}
async function carregarTarefas(){
  const [{data:eq},{data:ts,error}]=await Promise.all([SB.rpc('equipe'),SB.from('tarefas').select('*').order('prazo')]);
  EQUIPE=(eq||[]).map(p=>({...p,chave:p.chave||p.id}));TAREFAS=ts||[];
  TK_CONVITES=(eq||[]).some(p=>'chave' in p);
  if(error){tkStatus('Não foi possível carregar as tarefas agora.');return;}
  buildTarefas();tkStatus('Lista compartilhada: o que alguém marca aparece para toda a equipe.');
}
async function salvarTarefa(id,patch){
  const t=TAREFAS.find(x=>x.id===id);if(!t)return;Object.assign(t,patch);buildTarefas();
  const {error}=await SB.from('tarefas').update({...patch,atualizado_por:ME.id,atualizado_em:new Date().toISOString()}).eq('id',id);
  if(error){tkStatus('Não deu para salvar essa alteração. Recarregue a página e tente de novo.');carregarTarefas();}
}
document.addEventListener('change',e=>{const id=e.target.dataset&&e.target.dataset.tk;if(!id)return;
  if(e.target.type==='checkbox')salvarTarefa(id,{feita:e.target.checked});else salvarTarefa(id,patchResp(e.target.value));});
document.addEventListener('click',e=>{const b=e.target.closest('.tk-chip[data-f]');if(!b)return;tkFiltro=b.dataset.f;buildTarefas();});

/* ===== Abas ===== */
function montarAbas(){
  const tabs=document.getElementById('tabs');tabs.innerHTML='';
  const visiveis=ABAS.filter(a=>SECOES[a.id]);
  if(ME.papel==='admin')visiveis.push({id:'admin',view:'admin',label:'🔐 Admin'});
  visiveis.forEach((a,i)=>{const b=document.createElement('button');b.className='tab-btn';b.textContent=a.label;b.addEventListener('click',()=>abrirAba(a,b));tabs.appendChild(b);});
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  const inicial=visiveis.find(a=>'#'+a.id===location.hash)||visiveis[0];
  if(inicial)abrirAba(inicial,tabs.children[visiveis.indexOf(inicial)]);
}
function abrirAba(a,btn){
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('view-'+a.view).classList.add('active');btn.classList.add('active');
  history.replaceState(null,'','#'+a.id);
  if(a.id==='mapa'&&!mapaIniciado){mapaIniciado=true;requestAnimationFrame(initMapa);}
  if(a.id==='admin')carregarAdmin();
}

/* ===== Admin ===== */
function adMsg(id,t,tipo){const el=document.getElementById(id);el.hidden=!t;el.textContent=t||'';el.className='msg'+(tipo?' '+tipo:'');}
async function carregarAdmin(){
  const [{data:ps,error:e1},{data:cs},{data:ss}]=await Promise.all([
    SB.from('perfis').select('*').order('criado_em'),
    SB.from('convites').select('*').order('criado_em'),
    SB.from('secoes').select('id,titulo,papel_min').order('id')]);
  if(e1){adMsg('ad-users-msg','Não foi possível carregar os usuários.','err');return;}
  const ordem={pendente:0,ativo:1,bloqueado:2};
  document.getElementById('ad-users').innerHTML=(ps||[]).sort((a,b)=>ordem[a.status]-ordem[b.status]).map(p=>{
    const eu=p.id===ME.id;
    const acoes=eu?'<small>Você</small>':p.status==='pendente'?`<button class="btn-s ok" data-ad="aprovar" data-id="${p.id}">Aprovar</button><button class="btn-s danger" data-ad="bloquear" data-id="${p.id}">Recusar</button>`:p.status==='ativo'?`<button class="btn-s danger" data-ad="bloquear" data-id="${p.id}">Bloquear</button>`:`<button class="btn-s ok" data-ad="aprovar" data-id="${p.id}">Desbloquear</button>`;
    return `<tr><td><b>${esc(p.nome||'Sem nome')}</b><small>${esc(p.email)}</small></td>
      <td>${eu?esc(PAPEIS[p.papel]):`<select data-ad="papel" data-id="${p.id}" aria-label="Papel de ${esc(p.nome||p.email)}">${Object.keys(PAPEIS).map(k=>`<option value="${k}" ${p.papel===k?'selected':''}>${PAPEIS[k]}</option>`).join('')}</select>`}</td>
      <td><span class="st ${p.status}">${p.status}</span></td><td><div class="ad-actions">${acoes}</div></td></tr>`;}).join('')||'<tr><td colspan="4">Nenhum usuário ainda.</td></tr>';
  document.getElementById('ad-inv-list').innerHTML=(cs||[]).map(c=>`<tr><td>${c.nome?`<b>${esc(c.nome)}</b><small>${esc(c.email)}</small>`:esc(c.email)}</td><td>${esc(PAPEIS[c.papel])}</td><td><button class="btn-s danger" data-ad="desconvidar" data-email="${esc(c.email)}">Remover</button></td></tr>`).join('')||'<tr><td colspan="3"><small>Nenhum e-mail aguardando cadastro.</small></td></tr>';
  document.getElementById('ad-matrix').innerHTML=(ss||[]).map(s=>`<label class="ad-sec"><b>${esc(s.titulo)}</b><select data-ad="secao" data-id="${esc(s.id)}">${['colaborador','socio','admin'].map(k=>`<option value="${k}" ${s.papel_min===k?'selected':''}>${k==='colaborador'?'Todos (a partir de Colaborador)':k==='socio'?'Sócios e Admins':'Só Admins'}</option>`).join('')}</select></label>`).join('');
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('button[data-ad]');if(!b)return;
  const a=b.dataset.ad;b.disabled=true;let r;
  if(a==='aprovar')r=await SB.from('perfis').update({status:'ativo'}).eq('id',b.dataset.id);
  if(a==='bloquear')r=await SB.from('perfis').update({status:'bloqueado'}).eq('id',b.dataset.id);
  if(a==='desconvidar')r=await SB.from('convites').delete().eq('email',b.dataset.email);
  if(r&&r.error)adMsg(a==='desconvidar'?'ad-inv-msg':'ad-users-msg','Não foi possível salvar: '+r.error.message,'err');else adMsg('ad-users-msg','');
  carregarAdmin();
});
document.addEventListener('change',async e=>{
  const s=e.target.closest('select[data-ad]');if(!s)return;
  if(s.dataset.ad==='papel'){const {error}=await SB.from('perfis').update({papel:s.value}).eq('id',s.dataset.id);adMsg('ad-users-msg',error?'Não foi possível mudar o papel: '+error.message:'Papel atualizado.',error?'err':'ok');}
  if(s.dataset.ad==='secao'){const {error}=await SB.from('secoes').update({papel_min:s.value}).eq('id',s.dataset.id);adMsg('ad-mx-msg',error?'Não foi possível salvar: '+error.message:'Salvo. Vale para quem abrir o painel a partir de agora.',error?'err':'ok');}
  carregarAdmin();
});
document.getElementById('ad-inv-form').addEventListener('submit',async e=>{
  e.preventDefault();const email=document.getElementById('inv-email').value.trim().toLowerCase(),papel=document.getElementById('inv-papel').value;
  const nome=document.getElementById('inv-nome').value.trim();
  let {error}=await SB.from('convites').upsert({email,papel,nome,criado_por:ME.id});
  if(error&&/nome/.test(error.message))({error}=await SB.from('convites').upsert({email,papel,criado_por:ME.id}));
  adMsg('ad-inv-msg',error?'Não foi possível liberar: '+error.message:`${email} liberado como ${PAPEIS[papel]}. Mande o link do painel para a pessoa criar a conta.`,error?'err':'ok');
  if(!error){e.target.reset();carregarAdmin();}
});

/* ===== Login ===== */
function tela(nome){document.getElementById('boot').hidden=true;document.getElementById('app').hidden=true;document.getElementById('auth').hidden=false;
  document.querySelectorAll('[data-tela]').forEach(t=>t.hidden=t.dataset.tela!==nome);document.querySelectorAll('[data-msg]').forEach(m=>m.hidden=true);}
function msg(form,t,tipo){const m=form.querySelector('[data-msg]');m.hidden=false;m.textContent=t;m.className='msg'+(tipo?' '+tipo:'');}
function traduz(err){const m=(err&&err.message)||'';
  if(/Invalid login credentials/i.test(m))return 'E-mail ou senha incorretos.';
  if(/Email not confirmed/i.test(m))return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
  if(/already registered/i.test(m))return 'Já existe uma conta com esse e-mail. Use "Já tenho conta" ou "Esqueci a senha".';
  if(/Password should be/i.test(m))return 'A senha precisa ter pelo menos 8 caracteres.';
  if(/rate limit/i.test(m))return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
  return 'Algo deu errado: '+m;}
async function enviando(form,fn){const b=form.querySelector('button[type=submit]');b.disabled=true;try{await fn();}finally{b.disabled=false;}}
document.addEventListener('click',e=>{const ir=e.target.closest('[data-ir]');if(ir)tela(ir.dataset.ir);
  const ac=e.target.closest('[data-acao]');if(!ac)return;if(ac.dataset.acao==='sair')SB.auth.signOut().then(()=>location.reload());if(ac.dataset.acao==='recarregar')location.reload();});
document.getElementById('f-login').addEventListener('submit',e=>{e.preventDefault();const f=e.target;enviando(f,async()=>{
  const {error}=await SB.auth.signInWithPassword({email:f.querySelector('#li-email').value.trim(),password:f.querySelector('#li-senha').value});
  if(error)msg(f,traduz(error),'err');});});
document.getElementById('f-cadastro').addEventListener('submit',e=>{e.preventDefault();const f=e.target;enviando(f,async()=>{
  const email=f.querySelector('#ca-email').value.trim();
  const {data,error}=await SB.auth.signUp({email,password:f.querySelector('#ca-senha').value,options:{data:{nome:f.querySelector('#ca-nome').value.trim()},emailRedirectTo:location.origin+location.pathname}});
  if(error)return msg(f,traduz(error),'err');
  if(!data.session)msg(f,`Conta criada. Enviamos um link de confirmação para ${email}. Depois de confirmar, entre com seu e-mail e senha.`,'ok');});});
document.getElementById('f-esqueci').addEventListener('submit',e=>{e.preventDefault();const f=e.target;enviando(f,async()=>{
  const {error}=await SB.auth.resetPasswordForEmail(f.querySelector('#es-email').value.trim(),{redirectTo:location.origin+location.pathname});
  msg(f,error?traduz(error):'Se esse e-mail tiver conta, o link para criar uma senha nova chega em instantes.',error?'err':'ok');});});
document.getElementById('f-nova').addEventListener('submit',e=>{e.preventDefault();const f=e.target;enviando(f,async()=>{
  const {error}=await SB.auth.updateUser({password:f.querySelector('#ns-senha').value});
  if(error)return msg(f,traduz(error),'err');msg(f,'Senha salva. Abrindo o painel…','ok');setTimeout(()=>location.reload(),900);});});

/* ===== Inicialização ===== */
async function rota(session){
  if(!session){tela('login');return;}
  const {data:p}=await SB.from('perfis').select('*').eq('id',session.user.id).maybeSingle();
  if(!p||p.status==='pendente'){tela('pendente');return;}
  if(p.status==='bloqueado'){tela('bloqueado');return;}
  if(appIniciado)return;appIniciado=true;ME=p;
  const {data:ss,error}=await SB.from('secoes').select('id,titulo,papel_min,dados');
  if(error){tela('config');return;}
  SECOES={};(ss||[]).forEach(s=>SECOES[s.id]=s);
  document.getElementById('me-nome').textContent=p.nome||p.email;document.getElementById('me-papel').textContent=PAPEIS[p.papel];
  document.getElementById('auth').hidden=true;document.getElementById('boot').hidden=true;document.getElementById('app').hidden=false;
  if(SECOES.orcamento)renderOrcamento(SECOES.orcamento.dados);
  if(SECOES.org)renderOrg(SECOES.org.dados);
  if(SECOES.mkt)renderMkt(SECOES.mkt.dados);
  if(SECOES.crono){renderCrono(SECOES.crono.dados);carregarTarefas();
    SB.channel('tarefas').on('postgres_changes',{event:'*',schema:'public',table:'tarefas'},()=>carregarTarefas()).subscribe();}
  montarAbas();
}
(async function iniciar(){
  const cfg=window.CBB_CONFIG||{};
  if(!cfg.url||!cfg.key||!window.supabase){tela('config');return;}
  SB=window.supabase.createClient(cfg.url,cfg.key);
  let recuperando=/type=recovery/.test(location.hash);
  SB.auth.onAuthStateChange((ev,s)=>{
    if(ev==='PASSWORD_RECOVERY'){recuperando=true;tela('nova');return;}
    if(recuperando)return;
    if(ev==='SIGNED_IN'||ev==='SIGNED_OUT')setTimeout(()=>rota(s),0);
  });
  const {data:{session}}=await SB.auth.getSession();
  if(!recuperando)rota(session);
})();
