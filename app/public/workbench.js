// Unified AI workspace. Floating system tools still use the desktop window manager.
const wb={projects:[],tasks:[],runs:[],accounts:[],conversations:[],view:{type:'home'},projectTab:'Conversations',filePath:'',fileGeneration:0,generation:0,searchGeneration:0,searchIds:null,historyFilter:'all',signature:'',sidebarSignature:'',contextSignature:'',collapsed:new Set(),seen:{},readReady:false};
try{
  wb.collapsed=new Set(JSON.parse(localStorage.getItem('powerpilot.collapsedProjects')||'[]'));
  wb.seen=JSON.parse(localStorage.getItem('powerpilot.readMessages')||'{}')||{};
}catch{}
const wbCount=c=>c.assistantMessageCount??(Array.isArray(c.messages)?c.messages.filter(m=>m.role==='assistant').length:c.messageCount||0);
const wbVisible=()=>typeof document.visibilityState==='undefined'||document.visibilityState==='visible';
const wbUnread=c=>wbCount(c)>(wb.seen[c.id]??0);
function wbSaveSeen(){try{localStorage.setItem('powerpilot.readMessages',JSON.stringify(wb.seen));}catch{}}
function wbMarkRead(c){if(c&&wbVisible()){const count=wbCount(c);if(count>(wb.seen[c.id]??-1)){wb.seen[c.id]=count;wbSaveSeen();}}}
function wbTrackRead(rows,initial=false){
  let changed=false;
  for(const c of rows){
    if(initial&&!Object.hasOwn(wb.seen,c.id)){wb.seen[c.id]=wbCount(c);changed=true;}
    if(wb.view.type==='chat'&&wb.view.id===c.id)wbMarkRead(c);
  }
  if(changed)wbSaveSeen();
}
const wbStatus=text=>{$('wbStatus').textContent=text||'';};
const wbNode=(tag,cls,text)=>chatNode(tag,cls,text);
const wbButton=(label,fn,primary=false)=>chatButton(label,async()=>{try{await fn();}catch(e){wbStatus(e.message||String(e));}},primary?'button':'chat-button');
const wbList=x=>Array.isArray(x)?x:[];
const wbProject=id=>wb.projects.find(p=>p.id===id);
const wbTask=id=>wb.tasks.find(t=>t.id===id);
const wbRecord=id=>chatWindows.get(id)?.record||wb.conversations.find(c=>c.id===id)||wb.runs.find(c=>c.id===id);
const wbOpenRuns=()=>wb.runs.filter(r=>['running','queued'].includes(r.status)||r.approvalCount);
const wbTaskStates={todo:'À faire',in_progress:'En cours (manuel)',queued:'En file',running:'En cours',done:'Terminée',failed:'Échec',interrupted:'Interrompue',cancelled:'Annulée'};
const wbPriority={low:'Faible',normal:'Normale',high:'Haute',urgent:'Urgente'};
const wbRunState=r=>r.approvalCount?'Autorisation requise':chatStates[r.status]||r.status;
const wbActiveTask=t=>['queued','running'].includes(t.status);
const wbSelectedProject=()=>wb.view.type==='project'?wb.view.id:wb.view.type==='chat'?wbRecord(wb.view.id)?.projectId:wb.view.projectId||wbTask(wb.view.taskId)?.projectId||null;
function wbHeading(title,description=''){const h=wbNode('div','wb-heading');h.append(wbNode('h1','',title));if(description)h.append(wbNode('p','',description));return h;}
function wbEmpty(text){return wbNode('p','wb-empty',text);}
function wbField(root,label,tag='input',value='',options=null){
  const wrap=wbNode('label','wb-field',label),field=wbNode(tag);
  if(options)for(const [v,title] of options){const option=wbNode('option','',title);option.value=v;field.append(option);}
  field.value=value??'';wrap.append(field);root.append(wrap);return field;
}
function wbForm(root,title,subtitle,onSubmit,submitLabel){
  root.replaceChildren(wbHeading(title,subtitle));
  const form=wbNode('form','wb-form'),actions=wbNode('div','wb-actions'),submit=wbNode('button','button',submitLabel);
  submit.type='submit';actions.append(submit,wbButton('Annuler',()=>wbBack()));
  form.addEventListener('submit',async e=>{e.preventDefault();if(submit.disabled)return;submit.disabled=true;wbStatus('');try{await onSubmit();}catch(error){wbStatus(error.message);}finally{submit.disabled=false;}});
  root.append(form,actions);submit.setAttribute('form','wbActiveForm');form.id='wbActiveForm';return {form,submit};
}
function wbBack(){const back=wb.view.back||{type:'home'};wbNavigate(back);}
function wbRememberAccount(id){try{localStorage.setItem('powerpilot.engine',id);}catch{}}
function wbLastAccount(){try{return localStorage.getItem('powerpilot.engine')||'';}catch{return '';}}
function wbAccounts(){return wb.accounts.filter(a=>!['deleting','preparing','error','new'].includes(a.state));}
function wbAccountOptions(){return wbAccounts().map(a=>[a.id,a.name+' · '+engineLabel(a.provider)]);}
function wbProjectOptions(includeArchived=false){return [['','Sans projet'],...wb.projects.filter(p=>includeArchived||!p.archived).map(p=>[p.id,p.name])];}
async function refreshWorkbench({render=true}={}){
  const generation=++wb.generation;
  try{
    const [projects,tasks,runs,accounts]=await Promise.all(['/projects','/tasks','/runs','/accounts'].map(path=>agentApi(path)));
    if(generation!==wb.generation)return;
    const data=[wbList(projects),wbList(tasks),wbList(runs),wbList(accounts)],signature=JSON.stringify(data);
    for(const previous of wb.runs){const current=data[2].find(r=>r.id===previous.id);if(current?.approvalCount&&!previous.approvalCount&&!chatWindows.has(current.id))chatToast(current.name+' — Autorisation requise',true);else if(previous.status==='running'&&current&&current.status!=='running')chatToast(current.name+' — '+wbRunState(current),true);}
    [wb.projects,wb.tasks,wb.runs,wb.accounts]=data;wbTrackRead(wb.runs,!wb.runsReady);wb.runsReady=true;
    renderWorkbenchSidebar();renderWorkbenchContext();
    if(render&&signature!==wb.signature){
      if(['project','tasks','runs','history'].includes(wb.view.type)&&!(wb.view.type==='project'&&['Fichiers','Ressources'].includes(wb.projectTab)))renderWorkbenchView();
      if(wb.view.type==='home'&&!$('wbPane').querySelector('form'))renderWorkbenchView();
    }
    wb.signature=signature;
  }catch(e){wbStatus(e.message);}
}
function updateWorkbenchConversations(list){
  wbTrackRead(list,!wb.readReady);wb.readReady=true;wb.conversations=list;renderWorkbenchSidebar();renderWorkbenchContext();
  if(wb.view.type==='history'||wb.view.type==='project'&&wb.projectTab==='Conversations')renderWorkbenchView();
  else if(wb.view.type==='home'||wb.view.type==='newChat')renderRecentConversations($('wbPane').querySelector('.wb-recent-conversations'));
}
const wbMobile=()=>typeof matchMedia==='function'&&matchMedia('(max-width: 760px)').matches;
function wbPanelOpen(panel){return !$('workbench').classList.contains('wb-'+panel+'-hidden');}
function wbSyncPanels(){
  const sidebar=wbPanelOpen('sidebar'),context=wbPanelOpen('context');
  $('wbSidebarToggle').setAttribute('aria-expanded',String(sidebar));
  $('wbContextToggle').setAttribute('aria-expanded',String(context));
  $('wbDrawerBackdrop').hidden=!wbMobile()||!sidebar&&!context;
}
function wbSetPanel(panel,open){
  const root=$('workbench');
  root.classList.toggle('wb-'+panel+'-hidden',!open);
  if(open&&wbMobile())root.classList.add('wb-'+(panel==='sidebar'?'context':'sidebar')+'-hidden');
  wbSyncPanels();
}
function wbCloseDrawers(){
  if(!wbMobile())return;
  $('workbench').classList.add('wb-sidebar-hidden');$('workbench').classList.add('wb-context-hidden');wbSyncPanels();
}
function wbNavigate(view){
  wbCloseDrawers();
  wb.view=view;wbStatus('');
  for(const chat of chatWindows.values())if(chat.w.classList.contains('wb-embedded')){if(typeof cancelDictation==='function')cancelDictation(chat);chat.w.hidden=true;}
  $('wbChatHost').hidden=true;$('wbPane').hidden=false;
  if(view.type==='chat'){openChat(view.id).catch(e=>wbStatus(e.message));return;}
  renderWorkbenchView();renderWorkbenchSidebar();renderWorkbenchContext();
}
function showWorkbenchHome(){wbNavigate({type:'home'});refreshWorkbench();}
function wbProjectNav(id,tab='Conversations'){wb.projectTab=tab;wb.filePath='';wbNavigate({type:'project',id});}
function wbFormNav(type,extra={}){const back={...wb.view};wbNavigate({type,back,...extra});}
function wbConversationLink(c){
  const b=wbButton('',()=>openChat(c.id)),selected=wb.view.type==='chat'&&wb.view.id===c.id,unread=wbUnread(c),running=c.status==='running'||c.status==='queued';
  b.className='wb-navitem wb-conversation-link';b.classList.toggle('selected',selected);b.classList.toggle('unread',unread);
  const icon=wbNode('span','wb-conversation-icon',c.approvalCount?'!':running?'●':c.pinned?'◆':'·');
  icon.dataset.state=c.approvalCount?'approval':running?'running':'idle';
  b.append(icon,wbNode('span','wb-conversation-name',c.name));
  if(unread){const dot=wbNode('span','wb-unread-dot');dot.setAttribute('aria-label','Nouveau message');b.append(dot);}
  b.title=c.name+(unread?' · Nouveau message':'')+(c.approvalCount?' · Autorisation requise':running?' · En cours':'');
  b.setAttribute('aria-current',selected?'page':'false');return b;
}
function renderWorkbenchSidebar(){
  const q=$('wbSearch').value.trim().toLowerCase(),match=(...v)=>v.join(' ').toLowerCase().includes(q);
  const rows=wb.conversations.filter(c=>!c.archived).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updatedAt-a.updatedAt);
  const conversationMatches=c=>match(c.name,c.project,c.accountName)||wb.searchIds?.has(c.id);
  const projects=wb.projects.filter(p=>!p.archived&&(match(p.name,p.description)||rows.some(c=>c.projectId===p.id&&conversationMatches(c))));
  const signature=JSON.stringify([projects,rows,wb.view,wbOpenRuns().length,q,[...wb.collapsed],rows.map(c=>wbUnread(c)),[...(wb.searchIds||[])]]);
  if(signature===wb.sidebarSignature)return;wb.sidebarSignature=signature;
  $('wbActiveCount').textContent=wbOpenRuns().length?String(wbOpenRuns().length):'';
  const pList=$('wbProjects'),cList=$('wbConversations');pList.replaceChildren();cList.replaceChildren();
  for(const p of projects){
    const children=rows.filter(c=>c.projectId===p.id&&(!q||match(p.name,p.description)||conversationMatches(c)));
    const expanded=!!q||!wb.collapsed.has(p.id),group=wbNode('div','wb-project-group'),head=wbNode('div','wb-project-head');
    const toggle=wbButton(expanded?'⌄':'›',()=>{if(wb.collapsed.has(p.id))wb.collapsed.delete(p.id);else wb.collapsed.add(p.id);try{localStorage.setItem('powerpilot.collapsedProjects',JSON.stringify([...wb.collapsed]));}catch{}renderWorkbenchSidebar();});
    toggle.className='wb-project-toggle';toggle.setAttribute('aria-expanded',String(expanded));toggle.setAttribute('aria-label',(expanded?'Replier ':'Déplier ')+p.name);
    const link=wbButton('',()=>wbProjectNav(p.id));link.className='wb-navitem wb-project-link';link.append(wbNode('span','wb-conversation-name','▱ '+p.name));link.title=p.name;link.classList.toggle('selected',wb.view.type==='project'&&wb.view.id===p.id);
    if(children.some(wbUnread)){const dot=wbNode('span','wb-unread-dot');dot.setAttribute('aria-label','Conversation non lue');link.append(dot);}
    const add=wbButton('+',()=>wbFormNav('newChat',{projectId:p.id}));add.className='wb-project-toggle';add.title='Nouvelle conversation dans '+p.name;add.setAttribute('aria-label',add.title);
    head.append(toggle,link,add);group.append(head);
    if(expanded){const nested=wbNode('div','wb-project-children');for(const c of children)nested.append(wbConversationLink(c));if(!children.length)nested.append(wbNode('small','wb-muted','Aucune conversation'));group.append(nested);}
    pList.append(group);
  }
  if(!projects.length)pList.append(wbNode('small','wb-muted',q?'Aucun résultat':'Aucun projet'));
  const independent=rows.filter(c=>!c.projectId&&conversationMatches(c));
  for(const c of independent)cList.append(wbConversationLink(c));
  if(!independent.length)cList.append(wbNode('small','wb-muted',q?'Aucun résultat':'Aucune conversation indépendante'));
  for(const [id,type] of [['wbHome','home'],['wbAllTasks','tasks'],['wbAllRuns','runs']])$(id).classList.toggle('selected',wb.view.type===type);
}
function openWorkbenchChat(chat){
  wbCloseDrawers();
  wb.view={type:'chat',id:chat.id};wbStatus('');
  for(const c of chatWindows.values())if(c.w.classList.contains('wb-embedded')){if(c!==chat&&typeof cancelDictation==='function')cancelDictation(c);c.w.hidden=c!==chat;}
  if(!chat.w.classList.contains('wb-embedded')){chat.w.classList.add('wb-embedded');$('wbChatHost').append(chat.w);}
  chat.w.hidden=false;$('wbPane').hidden=true;$('wbChatHost').hidden=false;
  $('wbBreadcrumb').textContent=chat.record.name;
  wbMarkRead(chat.record);
  if(chat.record.projectId&&wb.collapsed.delete(chat.record.projectId)){try{localStorage.setItem('powerpilot.collapsedProjects',JSON.stringify([...wb.collapsed]));}catch{}}
  refreshChat(chat);renderWorkbenchSidebar();renderWorkbenchContext();
}
function closeWorkbenchChat(w,{completed=false}={}){
  const index=wins.indexOf(w);if(index>=0)wins.splice(index,1);
  w.onClose?.(completed);w.remove();updateDock();
}
function workbenchChatClosed(id){
  if(wb.view.type==='chat'&&wb.view.id===id){const next=[...chatWindows.values()].find(c=>c.id!==id&&c.w.classList.contains('wb-embedded'));if(next)openWorkbenchChat(next);else wbNavigate({type:'home'});}
  renderWorkbenchSidebar();renderWorkbenchContext();
}
function updateWorkbenchChat(chat){
  if(wb.view.type==='chat'&&wb.view.id===chat.id){$('wbBreadcrumb').textContent=chat.record.name;wbMarkRead(chat.record);renderWorkbenchContext();}
  renderWorkbenchSidebar();
}
function renderWorkbenchContext(){
  const view=wb.view,record=view.type==='chat'?wbRecord(view.id):null,p=wbProject(wbSelectedProject()),tasks=wb.tasks.filter(t=>p?t.projectId===p.id:record?t.sourceConversationId===record.id||t.id===record.taskId:!t.projectId),runs=wb.runs.filter(r=>p?r.projectId===p.id:record?r.parentConversationId===record.id||r.id===record.id:wbOpenRuns().some(a=>a.id===r.id));
  const signature=JSON.stringify([view,p,tasks,runs,record?.accountId,record?.status,record?.effectiveResources]);if(signature===wb.contextSignature)return;wb.contextSignature=signature;
  const root=$('wbContextBody');root.replaceChildren();
  if(p){root.append(wbButton(p.name,()=>wbProjectNav(p.id),true));const links=wbNode('div','wb-context-links');for(const t of ['Ressources','Fichiers','Instructions','Tâches','Agents'])links.append(wbButton(t==='Fichiers'?'Fichiers du projet':t,()=>wbProjectNav(p.id,t)));root.append(links);}
  else if(record?.kind!=='agent'&&record){root.append(wbNode('h3','','Conversation indépendante'),wbButton('Rattacher à un projet',()=>{const chat=chatWindows.get(record.id);if(chat&&chat.panel!=='config')toggleChatPanel(chat,'config');}));}
  else root.append(wbNode('p','wb-muted','Ressources et exécutions associées au travail en cours.'));
  if(record?.effectiveResources){const resources=record.effectiveResources;const links=wbNode('div','wb-context-links');links.append(wbButton(resources.environmentIds.length+' environnement(s)',()=>{const chat=chatWindows.get(record.id);if(chat&&chat.panel!=='environments')toggleChatPanel(chat,'environments');}),wbButton(resources.connectorGrants.length+' connecteur(s)',()=>{const chat=chatWindows.get(record.id);if(chat&&chat.panel!=='connectors')toggleChatPanel(chat,'connectors');}));root.append(links);}
  if(record?.kind==='agent'){const task=wbTask(record.taskId);if(task)root.append(wbNode('p','small-copy','Tâche : '+task.title),wbButton('Voir la tâche',()=>wbFormNav('taskForm',{taskId:task.id})));}
  const head=wbNode('div','wb-section-label');head.append(wbNode('span','','TÂCHES'),wbButton('+',()=>wbFormNav('taskForm',{projectId:p?.id||null,sourceConversationId:record?.kind==='conversation'||record&&!record.kind?record.id:undefined})));root.append(head);
  if(!tasks.length)root.append(wbNode('small','wb-muted','Aucune tâche associée.'));
  for(const t of tasks.slice(0,8)){const b=wbButton((t.status==='done'?'✓ ':t.blocked?'○ ':wbActiveTask(t)?'● ':'○ ')+t.title,()=>wbFormNav('taskForm',{taskId:t.id}));b.className='wb-context-row';root.append(b);}
  const title=wbNode('div','wb-section-label');title.append(wbNode('span','','AGENTS'),wbButton('Voir tout',()=>p?wbProjectNav(p.id,'Agents'):wbNavigate({type:'runs'})));root.append(title);
  const active=runs.filter(r=>['running','queued'].includes(r.status)||r.approvalCount);
  if(!active.length)root.append(wbNode('small','wb-muted','Aucune exécution active.'));
  for(const r of active.slice(0,8)){const card=wbNode('button','wb-agent-mini');card.type='button';card.append(wbNode('strong','',r.name),wbNode('small','',r.accountName+' · '+wbRunState(r)));card.addEventListener('click',()=>openChat(r.id).catch(e=>wbStatus(e.message)));root.append(card);}
}
function wbConversationRow(c){
  const row=wbNode('article','wb-row'),open=wbButton(c.name,()=>openChat(c.id));open.className='wb-row-main';
  const info=wbNode('div','wb-row-info');info.append(open,wbNode('small','',c.accountName+' · '+(c.approvalCount?'Autorisation requise':chatStates[c.status]||c.status)+' · '+c.messageCount+' messages'));
  const actions=wbNode('div','wb-actions');actions.append(wbButton(c.pinned?'◆':'◇',()=>editChat(c.id,{pinned:!c.pinned})),wbButton('Renommer',async()=>{const n=prompt('Nom de la conversation',c.name);if(n?.trim())await editChat(c.id,{name:n.trim()});}),wbButton(c.archived?'Restaurer':'Archiver',()=>editChat(c.id,{archived:!c.archived})),wbButton('Exporter',async()=>chatExport(await agentApi(chatPath(c.id)))),wbButton('Supprimer',()=>deleteChat(c.id,c.name)));
  row.append(info,actions);return row;
}
function wbConversationList(root,rows){if(!rows.length)root.append(wbEmpty('Aucune conversation.'));for(const c of rows.slice().sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updatedAt-a.updatedAt))root.append(wbConversationRow(c));}
function renderRecentConversations(section){
  if(!section)return;
  const recent=wb.conversations.filter(c=>!c.archived).sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,5),signature=JSON.stringify(recent);
  if(section.dataset.signature===signature)return;
  section.dataset.signature=signature;section.hidden=!recent.length;section.replaceChildren();
  if(recent.length){section.append(wbNode('h2','wb-subheading','Conversations récentes'));wbConversationList(section,recent);}
}
function wbNewConversation(root,projectId=null){
  const p=wbProject(projectId),options=wbAccountOptions(),last=wbLastAccount();
  root.replaceChildren(wbHeading(p?'Nouvelle conversation · '+p.name:'Nouvelle conversation','Choisis le moteur IA pour commencer.'));
  if(!options.length){root.append(wbEmpty('Aucun moteur prêt à être utilisé.'),wbButton('Configurer un moteur IA',()=>openApp('aiAccounts'),true),wbButton('Actualiser les moteurs',async()=>{await refreshWorkbench({render:false});wbNewConversation(root,projectId);}));return;}
  const form=wbNode('form','wb-form wb-quick-form'),engine=wbField(form,'Moteur IA','select',options.some(x=>x[0]===last)?last:options[0][0],options),name=wbField(form,'Nom (facultatif)','input');
  name.maxLength=80;name.placeholder='Titre automatique au premier message';
  const submit=wbNode('button','button','Créer la conversation');submit.type='submit';
  const row=wbNode('div','wb-actions');row.append(submit,wbButton('Configuration avancée',async()=>{agentPreset={accountId:engine.value,projectId:projectId||''};openApp('agentSetup');await loadAgentChoices();}));form.append(row);
  form.addEventListener('submit',async e=>{e.preventDefault();if(submit.disabled)return;submit.disabled=true;try{const c=await agentApi('/conversations',{accountId:engine.value,name:name.value,projectId:projectId||null});wbRememberAccount(engine.value);await loadAgentConversations(c.id);}catch(error){wbStatus(error.message);}finally{submit.disabled=false;}});
  root.append(form);
  if(!projectId){const recent=wbNode('section','wb-recent-conversations');root.append(recent);renderRecentConversations(recent);}
}
function wbProjectForm(root,id){
  const p=wbProject(id);const {form}=wbForm(root,p?'Modifier le projet':'Nouveau projet','Les fichiers et instructions restent indépendants des moteurs.',async()=>{
    const result=await agentApi('/projects'+(p?'/'+p.id+'/edit':''),{name:name.value,description:description.value,instructions:instructions.value});
    await refreshWorkbench({render:false});wbProjectNav(result.id);
  },p?'Enregistrer':'Créer le projet');
  const name=wbField(form,'Nom','input',p?.name);name.required=true;name.maxLength=80;
  const description=wbField(form,'Description','textarea',p?.description);description.rows=3;description.maxLength=8000;
  const instructions=wbField(form,'Instructions communes','textarea',p?.instructions);instructions.rows=9;instructions.maxLength=20000;
}
function wbTaskForm(root,view){
  const task=wbTask(view.taskId),source=wbRecord(view.sourceConversationId||task?.sourceConversationId),projectId=task?(task.projectId||''):(source?.projectId||view.projectId||'');
  const active=task&&wbActiveTask(task);
  const {form,submit}=wbForm(root,task?'Tâche · '+task.title:'Nouvelle tâche',active?'Un agent exécute cette tâche. Interromps-le pour modifier l’objectif.':'Définis l’objectif, puis réalise la tâche manuellement ou délègue-la à un agent.',async()=>{
    const body={title:title.value,description:description.value,deliverables:deliverables.value,result:result.value,assignee:assignee.value,priority:priority.value,status:status.value,projectId:project.value||null,dependencies:[...deps.querySelectorAll('input:checked')].map(x=>x.value)};
    if(!task&&source)body.sourceConversationId=source.id;
    await agentApi('/tasks'+(task?'/'+task.id+'/edit':''),body);await refreshWorkbench({render:false});wbBack();
  },task?'Enregistrer':'Créer');
  const title=wbField(form,'Titre','input',task?.title);title.required=true;title.maxLength=160;
  const project=wbField(form,'Projet','select',projectId,wbProjectOptions(true));project.disabled=!!source||!!task?.runs?.length;
  const description=wbField(form,'Objectif / description','textarea',task?.description);description.rows=5;description.maxLength=20000;
  const deliverables=wbField(form,'Livrables attendus','textarea',task?.deliverables);deliverables.rows=3;deliverables.maxLength=8000;
  const result=wbField(form,'Compte rendu / résultat','textarea',task?.result);result.rows=3;result.maxLength=30000;
  const assignee=wbField(form,'Responsable (facultatif)','input',task?.assignee);assignee.maxLength=160;
  const priority=wbField(form,'Priorité','select',task?.priority||'normal',Object.entries(wbPriority));
  const status=wbField(form,'Statut','select',task?.status||'todo',Object.entries(wbTaskStates).filter(([v])=>!['queued','running'].includes(v)||v===task?.status));
  const deps=wbNode('div','wb-checks');form.append(wbNode('h3','','Dépendances'),deps);
  function options(){deps.replaceChildren();for(const t of wb.tasks.filter(t=>t.id!==task?.id&&(t.projectId||'')===project.value)){const l=wbNode('label','wb-check'),check=wbNode('input');check.type='checkbox';check.value=t.id;check.checked=(task?.dependencies||[]).includes(t.id);l.append(check,document.createTextNode(t.title+' · '+wbTaskStates[t.status]));deps.append(l);}if(!deps.children.length)deps.append(wbNode('small','wb-muted','Aucune autre tâche dans ce contexte.'));}
  project.addEventListener('change',options);options();
  if(active){for(const f of form.querySelectorAll('input,select,textarea'))f.disabled=true;submit.disabled=true;}
  if(task){const history=wbNode('section','wb-block');history.append(wbNode('h2','','Exécutions et résultats'));
    if(task.result)history.append(renderChatMarkdown(task.result));
    const runs=wb.runs.filter(r=>r.taskId===task.id);wbRunsList(history,runs);
    if(!active&&!['done','cancelled'].includes(task.status))history.append(wbButton('Lancer un agent',()=>wbFormNav('runForm',{taskId:task.id}),true));
    root.append(history);
  }
}
function wbTaskList(root,tasks){
  if(!tasks.length)root.append(wbEmpty('Aucune tâche pour le moment.'));
  const ordered=tasks.slice().sort((a,b)=>Number(a.status==='done')-Number(b.status==='done')||['low','normal','high','urgent'].indexOf(b.priority)-['low','normal','high','urgent'].indexOf(a.priority)||b.updatedAt-a.updatedAt);
  for(const t of ordered){
    const row=wbNode('article','wb-row wb-task-row'),info=wbNode('div','wb-row-info'),open=wbButton(t.title,()=>wbFormNav('taskForm',{taskId:t.id}));open.className='wb-row-main';
    info.append(open,wbNode('small','',[t.projectName||'Sans projet',wbPriority[t.priority],t.assignee,t.blocked?'Dépendances en attente':''].filter(Boolean).join(' · ')));
    const state=wbNode('span','wb-pill',wbTaskStates[t.status]||t.status);state.dataset.state=t.status;
    const actions=wbNode('div','wb-actions');actions.append(state);
    if(!wbActiveTask(t)&&!['done','cancelled'].includes(t.status))actions.append(wbButton('Lancer un agent',()=>wbFormNav('runForm',{taskId:t.id}),true));
    if(!wbActiveTask(t)&&!t.runs?.length)actions.append(wbButton('Supprimer',async()=>{if(confirm('Supprimer cette tâche ?')){await agentApi('/tasks/'+t.id+'/remove',{});await refreshWorkbench();}}));
    row.append(info,actions);root.append(row);
  }
}
function wbRunsList(root,runs){
  if(!runs.length)root.append(wbEmpty('Aucun agent lancé.'));
  for(const r of runs.slice().sort((a,b)=>Number(['running','queued'].includes(b.status))-Number(['running','queued'].includes(a.status))||b.updatedAt-a.updatedAt)){
    const row=wbNode('article','wb-row'),info=wbNode('div','wb-row-info'),open=wbButton(r.name,()=>openChat(r.id));open.className='wb-row-main';
    info.append(open,wbNode('small','',r.accountName+' · '+(r.project||'Sans projet')));
    const state=wbNode('span','wb-pill',wbRunState(r));state.dataset.state=r.status;
    const actions=wbNode('div','wb-actions');actions.append(state,wbButton('Ouvrir',()=>openChat(r.id)));
    if(['queued','running'].includes(r.status))actions.append(wbButton('Interrompre',async()=>{await agentApi(chatPath(r.id,'stop'),{});await refreshWorkbench();}));
    else if(['interrupted','error','cancelled'].includes(r.status)&&r.accountId)actions.append(wbButton('Reprendre',async()=>{const note=prompt('Consigne facultative de reprise','');if(note!==null){await agentApi('/runs/'+r.id+'/resume',{note});await refreshWorkbench();}}));
    row.append(info,actions);root.append(row);
  }
}
function wbRunForm(root,view){
  const task=wbTask(view.taskId);if(!task){root.replaceChildren(wbEmpty('Tâche introuvable.'));return;}
  const options=wbAccountOptions();if(!options.length){root.replaceChildren(wbHeading('Lancer un agent'),wbEmpty('Aucun moteur prêt.'),wbButton('Configurer un moteur',()=>openApp('aiAccounts'),true),wbButton('Retour',wbBack));return;}
  let readGrants=()=>[],envFields=[];
  const {form,submit}=wbForm(root,'Lancer un agent',task.title+(task.blocked?' · Les dépendances doivent se terminer avant le démarrage.':''),async()=>{
    const body={taskId:task.id,accountId:engine.value,environmentIds:envFields.filter(x=>x.checked).map(x=>x.value),connectorGrants:readGrants()||[]};
    if(inherit?.checked)body.inheritFrom=source.id;
    const run=await agentApi('/runs',body);wbRememberAccount(engine.value);await refreshWorkbench({render:false});await openChat(run.id);
  },'Lancer');
  const last=wbLastAccount(),candidate=wbRecord(task.sourceConversationId),source=candidate&&(candidate.projectId||null)===(task.projectId||null)?candidate:null,engine=wbField(form,'Moteur IA','select',options.some(x=>x[0]===source?.accountId)?source.accountId:options.some(x=>x[0]===last)?last:options[0][0],options);
  let inherit;
  if(source){const label=wbNode('label','wb-check');inherit=wbNode('input');inherit.type='checkbox';inherit.checked=true;label.append(inherit,document.createTextNode('Hériter des accès de « '+source.name+' »'));form.append(label);}
  const resources=wbNode('div','wb-block'),allowed=wbNode('div','wb-checks'),grants=wbNode('div','connector-grants');
  if(task.projectId)resources.append(wbNode('p','small-copy','Les ressources du projet sont héritées. Sélectionne ici des accès supplémentaires.'));
  resources.append(wbNode('h3','','Environnements autorisés'),allowed,wbNode('h3','','Connecteurs autorisés'),grants);form.append(resources);
  resources.hidden=!!inherit?.checked;inherit?.addEventListener('change',()=>resources.hidden=inherit.checked);
  submit.disabled=true;
  (async()=>{try{const envs=(await Promise.all([envApi('/api/environments').catch(()=>[]),envApi('/api/remote-environments').catch(()=>[])])).flat();
    for(const item of envs.filter(e=>e.state!=='unconfigured')){const l=wbNode('label','wb-check'),check=wbNode('input');check.type='checkbox';check.value=item.id;const detail=wbNode('span','resource-choice-text',item.name+(wbProject(task.projectId)?.environmentIds?.includes(item.id)?' · Hérité du projet':''));
      if(typeof resourceSummary==='function'){detail.append(wbNode('small','small-copy',resourceSummary(item)));if(item.description)detail.append(wbNode('small','',item.description));}l.append(check,detail);allowed.append(l);envFields.push(check);}
    if(!envFields.length)allowed.append(wbNode('small','wb-muted','Aucun environnement configuré.'));
    readGrants=await renderConnectorGrants(grants);submit.disabled=false;
  }catch(e){wbStatus(e.message);}})();
}
async function wbFiles(root,p,path=wb.filePath){
  wb.filePath=path;const request=++wb.fileGeneration;
  const box=wbNode('div','wb-block'),toolbar=wbNode('div','wb-actions'),filePath=(name)=>path?path+'/'+name:name;
  root.append(box);toolbar.append(wbButton('↑ Parent',()=>{wb.filePath=path.split('/').slice(0,-1).join('/');renderWorkbenchView();}),wbButton('Actualiser',()=>renderWorkbenchView()),wbButton('+ Dossier',async()=>{const name=prompt('Nom du dossier');if(name){await agentApi('/projects/'+p.id+'/file-action',{action:'mkdir',path:filePath(name)});renderWorkbenchView();}}));
  const input=wbNode('input');input.type='file';input.multiple=true;input.hidden=true;toolbar.append(wbButton('Téléverser',()=>input.click(),true),input);
  input.addEventListener('change',async()=>{try{for(const f of input.files){if(f.size>8*1024*1024)throw Error('Maximum 8 Mio par fichier.');const res=await fetch('/api/agents/projects/'+p.id+'/upload?path='+encodeURIComponent(filePath(f.name)),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:f});if(!res.ok)throw Error((await res.json()).error||'Échec du téléversement.');}renderWorkbenchView();}catch(e){wbStatus(e.message);}});
  const title=wbNode('h3','','Dossier du projet'),description=wbNode('p','small-copy','Espace commun aux conversations et agents : documentation, ressources et livrables partagés.');
  box.append(title,description,toolbar,wbNode('p','small-copy','/ '+path),wbNode('p','wb-muted','Chargement des fichiers…'));
  try{
    const files=await agentApi('/projects/'+p.id+'/files?path='+encodeURIComponent(path));
    if(wb.view.type!=='project'||wb.view.id!==p.id||wb.projectTab!=='Fichiers'||request!==wb.fileGeneration)return;
    box.replaceChildren(title,description,toolbar,wbNode('p','small-copy','/ '+path));
    if(!files.length)box.append(wbEmpty('Dossier vide.'));
    for(const f of files.slice().sort((a,b)=>Number(b.type==='directory')-Number(a.type==='directory')||a.name.localeCompare(b.name))){
      const full=filePath(f.name),row=wbNode('div','wb-row'),info=wbNode('div','wb-row-info'),open=wbButton((f.type==='directory'?'▱ ':'▤ ')+f.name,async()=>{if(f.type==='directory'){wb.filePath=full;renderWorkbenchView();}else{
        const res=await fetch('/api/agents/projects/'+p.id+'/download?path='+encodeURIComponent(full));if(!res.ok)throw Error('Fichier illisible.');
        const bytes=await res.arrayBuffer();const text=new TextDecoder('utf-8',{fatal:true});let value;try{value=text.decode(bytes);}catch{throw Error('Fichier binaire : utilise Télécharger.');}
        const preview=wbNode('div','wb-file-preview');preview.append(wbButton('Fermer l’aperçu',()=>preview.remove()),wbNode('pre','',value.slice(0,150000)));box.append(preview);
      }});open.className='wb-row-main';info.append(open,wbNode('small','',f.type==='directory'?'Dossier':Math.round(f.size/1024*10)/10+' Kio'));
      const a=wbNode('div','wb-actions');
      if(f.type==='file'){const dl=wbNode('a','chat-button','Télécharger');dl.href='/api/agents/projects/'+p.id+'/download?path='+encodeURIComponent(full);dl.download=f.name;a.append(dl);}
      a.append(wbButton('Renommer',async()=>{const name=prompt('Nouveau nom',f.name);if(name){await agentApi('/projects/'+p.id+'/file-action',{action:'rename',path:full,name});renderWorkbenchView();}}),wbButton('Supprimer',async()=>{if(confirm('Supprimer « '+f.name+' » ? (Les dossiers doivent être vides.)')){await agentApi('/projects/'+p.id+'/file-action',{action:'remove-entry',path:full});renderWorkbenchView();}}));row.append(info,a);box.append(row);
    }
  }catch(e){wbStatus(e.message);}
}
async function wbResources(root,p){
  const section=wbNode('div','wb-resource-sections');
  const toolbar=wbNode('div','wb-actions');
  toolbar.append(wbButton('+ Créer ou connecter un environnement',()=>beginEnvironmentCreation({origin:'workbench',context:'Nouvel environnement partagé par '+p.name,onCreated:async item=>{
    await attachCreatedResource(item,{projectId:p.id});wbProjectNav(p.id,'Ressources');
  }}),true),wbButton('Inventaire',()=>openApp('environments')),wbButton('Connecteurs',()=>openApp('connectors')),wbButton('Actualiser',async()=>{await refreshWorkbench({render:false});renderWorkbenchView();}));
  section.append(wbNode('p','small-copy','Ces accès sont hérités par les conversations du projet. Les conversations peuvent avoir leurs propres accès ou exclusions. Retirer un accès ne supprime pas la ressource. Les environnements sont des espaces de travail distincts du dossier du projet.'),toolbar);
  const capacity=wbNode('div','resource-capacity');section.append(capacity);root.append(section);renderHostCapacity(capacity);
  try{
    const catalog=await resourceApi();
    if(wb.view.type!=='project'||wb.view.id!==p.id||wb.projectTab!=='Ressources'||!section.isConnected)return;
    for(const [kind,label,items] of [['environment','Environnements',catalog.environments],['connector','Connecteurs',catalog.connectors]]){
      const block=wbNode('div','wb-block'),choices=wbNode('div','resource-choices');
      block.append(wbNode('h3','',label),choices);section.append(block);
      if(kind==='environment'&&catalog.warning){choices.append(wbNode('p','chat-error',catalog.warning));continue;}
      const read=renderResourceChoices(choices,items,p,kind,{project:true});
      block.append(wbButton('Enregistrer '+label.toLowerCase(),async()=>{await agentApi('/projects/'+p.id+'/edit',read());await refreshWorkbench({render:false});chatToast('Ressources du projet enregistrées.');renderWorkbenchView();},true));
    }
  }catch(e){section.append(wbNode('p','chat-error',e.message));}
}
function renderWorkbenchView(){
  const root=$('wbPane'),v=wb.view;
  if(v.type==='chat')return;root.replaceChildren();
  $('wbBreadcrumb').textContent={home:'Espace de travail',history:'Historique',tasks:'Toutes les tâches',runs:'Agents autonomes',project:'Projet',projectForm:'Projets',taskForm:'Tâches',runForm:'Nouvel agent',newChat:'Nouvelle conversation'}[v.type]||'Espace de travail';
  if(v.type==='home'||v.type==='newChat'){wbNewConversation(root,v.projectId);return;}
  if(v.type==='projectForm'){wbProjectForm(root,v.id);return;}
  if(v.type==='taskForm'){wbTaskForm(root,v);return;}
  if(v.type==='runForm'){wbRunForm(root,v);return;}
  if(v.type==='history'){
    root.append(wbHeading('Historique','Toutes les conversations, y compris les archives.'));
    const actions=wbNode('div','wb-actions');for(const [key,name] of [['all','Toutes'],['active','Actives'],['pinned','Épinglées'],['running','En cours'],['archived','Archivées']]){
      const b=wbButton(name,()=>{wb.historyFilter=key;renderWorkbenchView();},wb.historyFilter===key);actions.append(b);
    }actions.append(wbButton('Notifications',()=>$('agentNotify').click()),wbButton('Actualiser',()=>loadAgentConversations()));root.append(actions);
    const q=$('wbSearch').value.trim().toLowerCase(),f=wb.historyFilter;
    wbConversationList(root,wb.conversations.filter(c=>(!q||wb.searchIds?.has(c.id)||[c.name,c.project,c.accountName].join(' ').toLowerCase().includes(q))&&(f==='all'||f==='active'&&!c.archived||f==='pinned'&&c.pinned||f==='running'&&c.status==='running'||f==='archived'&&c.archived)));
    root.append(wbNode('h2','wb-subheading','Projets archivés'));for(const p of wb.projects.filter(p=>p.archived))root.append(wbButton(p.name,()=>wbProjectNav(p.id)));return;
  }
  if(v.type==='tasks'){root.append(wbHeading('Toutes les tâches'),wbButton('+ Nouvelle tâche',()=>wbFormNav('taskForm'),true));wbTaskList(root,wb.tasks);return;}
  if(v.type==='runs'){root.append(wbHeading('Agents autonomes','Exécutions actives, en file d’attente et historique.'),wbButton('Créer une tâche',()=>wbFormNav('taskForm'),true));wbRunsList(root,wb.runs);return;}
  if(v.type==='project'){
    const p=wbProject(v.id);if(!p){root.append(wbEmpty('Projet introuvable.'));return;}
    $('wbBreadcrumb').textContent=p.name;root.append(wbHeading(p.name,p.description),wbNode('p','small-copy',p.archived?'Projet archivé':p.conversationCount+' conversations · '+p.taskCount+' tâches · '+p.agentCount+' agents'));
    const actions=wbNode('div','wb-actions');actions.append(wbButton('+ Conversation',()=>wbFormNav('newChat',{projectId:p.id}),true),wbButton('+ Tâche',()=>wbFormNav('taskForm',{projectId:p.id})),wbButton('Modifier',()=>wbFormNav('projectForm',{id:p.id})),wbButton(p.archived?'Restaurer':'Archiver',async()=>{if(p.archived||confirm('Archiver ce projet ? Les données restent conservées.')){await agentApi('/projects/'+p.id+'/edit',{archived:!p.archived});await refreshWorkbench();}}));
    root.append(actions);const tabs=wbNode('div','wb-project-tabs');
    for(const t of ['Conversations','Ressources','Fichiers','Instructions','Tâches','Agents']){const b=wbButton(t,()=>{wb.projectTab=t;wb.filePath='';renderWorkbenchView();});b.classList.toggle('selected',t===wb.projectTab);tabs.append(b);}root.append(tabs);
    if(wb.projectTab==='Conversations')wbConversationList(root,wb.conversations.filter(c=>c.projectId===p.id));
    if(wb.projectTab==='Fichiers')wbFiles(root,p);
    if(wb.projectTab==='Ressources')wbResources(root,p);
    if(wb.projectTab==='Instructions'){const block=wbNode('div','wb-block');block.append(p.instructions?renderChatMarkdown(p.instructions):wbEmpty('Aucune instruction commune.'),wbButton('Modifier les instructions',()=>wbFormNav('projectForm',{id:p.id}),true));root.append(block);}
    if(wb.projectTab==='Tâches')wbTaskList(root,wb.tasks.filter(t=>t.projectId===p.id));
    if(wb.projectTab==='Agents')wbRunsList(root,wb.runs.filter(r=>r.projectId===p.id));
  }
}
$('wbNewChat').addEventListener('click',()=>wbFormNav('newChat'));
$('wbNewProject').addEventListener('click',()=>wbFormNav('projectForm'));
$('wbHome').addEventListener('click',showWorkbenchHome);
$('wbAllTasks').addEventListener('click',()=>wbNavigate({type:'tasks'}));
$('wbAllRuns').addEventListener('click',()=>wbNavigate({type:'runs'}));
$('wbHistory').addEventListener('click',()=>wbNavigate({type:'history'}));
$('wbSearch').addEventListener('input',async()=>{const q=$('wbSearch').value.trim(),generation=++wb.searchGeneration;wb.searchIds=null;renderWorkbenchSidebar();if(wb.view.type==='history')renderWorkbenchView();if(q)try{const rows=await agentApi('/conversations?q='+encodeURIComponent(q));if(generation===wb.searchGeneration){wb.searchIds=new Set(rows.map(c=>c.id));renderWorkbenchSidebar();if(wb.view.type==='history')renderWorkbenchView();}}catch{}});

$('wbSidebarToggle').addEventListener('click',()=>wbSetPanel('sidebar',!wbPanelOpen('sidebar')));
$('wbSidebarClose').addEventListener('click',()=>{wbSetPanel('sidebar',false);$('wbSidebarToggle').focus?.();});
$('wbContextToggle').addEventListener('click',()=>wbSetPanel('context',!wbPanelOpen('context')));
$('wbContextClose').addEventListener('click',()=>{wbSetPanel('context',false);$('wbContextToggle').focus?.();});
$('wbDrawerBackdrop').addEventListener('click',wbCloseDrawers);
$('wbContextBody').addEventListener('click',e=>{if(wbMobile()&&e.target.closest?.('button'))wbSetPanel('context',false);});
document.addEventListener?.('keydown',e=>{if(e.key==='Escape'&&wbMobile()&&!e.defaultPrevented&&(wbPanelOpen('sidebar')||wbPanelOpen('context'))){wbCloseDrawers();e.preventDefault();}});
if(typeof matchMedia==='function'){
  if(matchMedia('(max-width: 1000px)').matches)wbSetPanel('context',false);
  const mobile=matchMedia('(max-width: 760px)');
  if(mobile.matches)wbCloseDrawers();
  mobile.addEventListener?.('change',()=>{if(mobile.matches)wbCloseDrawers();else wbSyncPanels();});
}
wbSyncPanels();
document.addEventListener?.('visibilitychange',()=>{if(wb.view.type==='chat'){wbMarkRead(wbRecord(wb.view.id));renderWorkbenchSidebar();}});
showWorkbenchHome();loadAgentConversations();setInterval(refreshWorkbench,4000);
