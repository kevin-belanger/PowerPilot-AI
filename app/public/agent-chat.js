// Conversation manager and independent chat windows.
const chatWindows=new Map();
let agentConversations=[],agentListTimer=null,agentListGeneration=0,agentSearchGeneration=0,agentSearchIds=null,agentShareTarget=null,agentManagerSignature='';
const chatStates={sleeping:'En veille',running:'En cours',interrupted:'Interrompue',error:'Erreur',unassigned:'Sans moteur',switching:'Transfert en cours',queued:'En attente',completed:'Terminé',cancelled:'Annulé'};
const engineLabel=provider=>provider==='claude'?'Claude Code':provider==='codex'?'Codex':'Aucun moteur';
const chatPath=(c,action)=>'/conversations/'+c+(action?'/'+action:'');
let toastTimer;
function chatToast(message,notify=false){
  const target=$('desktopToast');target.textContent=message;target.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>target.hidden=true,5000);
  if(notify&&typeof Notification!=='undefined'&&Notification.permission==='granted')try{new Notification('PowerPilot AI',{body:message});}catch{}
}
function chatDownload(name,content,type='text/markdown;charset=utf-8'){const href=URL.createObjectURL(new Blob([content],{type})),a=chatNode('a');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),2000);}
function chatExport(c){chatDownload((c.name||'conversation').replace(/[\\/:*?"<>|]/g,'_')+'.md','# '+c.name+'\n\n'+c.messages.map(m=>'## '+(m.role==='user'?'Utilisateur':m.engine?.name||'Agent')+'\n\n'+m.text).join('\n\n'));}
function chatError(e){chatToast(e.message||String(e));}
async function editChat(id,changes){const result=await agentApi(chatPath(id,'edit'),changes);const current=chatWindows.get(id);if(current)renderChatRecord(current,result);await loadAgentConversations();return result;}
async function deleteChat(id,name){
  if(!confirm('Supprimer définitivement « '+name+' » ? Son historique et son dossier de travail seront supprimés. Les modifications déjà effectuées sur les environnements ne sont pas annulées.'))return;
  await agentApi(chatPath(id,'remove'),{});const current=chatWindows.get(id);if(current)closeApp(current.w.id,{completed:true});await loadAgentConversations();chatToast('Conversation supprimée.');
}
function managerAction(label,fn){return chatButton(label,async()=>{try{await fn();}catch(e){chatError(e);}});}
function renderConversationManager(){
  const list=$('agentConversationList');list.replaceChildren();
  const filter=$('agentFilter').value||'active',q=$('agentSearch').value.trim().toLowerCase();
  let rows=agentConversations.filter(c=>{
    const matching=!q||(agentSearchIds?.has(c.id)??[c.name,c.project,c.accountName].join(' ').toLowerCase().includes(q));
    return matching&&(filter==='all'||filter==='archived'&&c.archived||filter==='active'&&!c.archived||filter==='running'&&c.status==='running'||filter==='pinned'&&c.pinned);
  }).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.updatedAt-a.updatedAt);
  if(!rows.length){list.append(chatNode('p','empty-env',q?'Aucun résultat.':'Aucune conversation dans cette vue.'));return;}
  const groups=new Map();for(const row of rows){const group=row.project||'Sans projet';if(!groups.has(group))groups.set(group,[]);groups.get(group).push(row);}
  for(const [name,items] of groups){
    const heading=chatNode('h2','conversation-group',name);list.append(heading);
    for(const c of items){
      const card=chatNode('article','conversation-card'),info=chatNode('button','conversation-open');info.type='button';
      info.append(chatNode('strong','',c.name),chatNode('small','',(c.accountId?c.accountName+' · '+engineLabel(c.provider):'Aucun moteur')+' · '+(c.approvalCount?'Autorisation requise':chatStates[c.status]||c.status)+' · '+(c.messageCount||0)+' messages'));
      info.addEventListener('click',()=>openChat(c.id).catch(chatError));
      const actions=chatNode('div','conversation-actions');actions.append(
        managerAction(c.pinned?'Désépingler':'Épingler',()=>editChat(c.id,{pinned:!c.pinned})),
        managerAction('Renommer',async()=>{const value=prompt('Nom de la conversation',c.name);if(value?.trim())await editChat(c.id,{name:value.trim()});}),
        managerAction(c.archived?'Restaurer':'Archiver',()=>editChat(c.id,{archived:!c.archived})),
        managerAction('Changer de moteur',async()=>{const chat=await openChat(c.id);if(chat.panel!=='engine')toggleChatPanel(chat,'engine');}),
        managerAction('Exporter',async()=>chatExport(await agentApi(chatPath(c.id)))),
        managerAction('Supprimer',()=>deleteChat(c.id,c.name))
      );card.append(info,actions);list.append(card);
    }
  }
}
async function loadAgentConversations(preferredId){
  clearTimeout(agentListTimer);const generation=++agentListGeneration;
  try{
    const list=await agentApi('/conversations');if(generation!==agentListGeneration)return;
    for(const previous of agentConversations){
      const current=list.find(c=>c.id===previous.id);
      if(current?.approvalCount&&!previous.approvalCount&&!chatWindows.has(current.id))chatToast(current.name+' — Autorisation requise',true);
      if(previous.status==='running'&&current&&current.status!=='running')chatToast(current.name+' — '+(chatStates[current.status]||current.status),true);
    }
    const removed=agentConversations.some(c=>!list.some(row=>row.id===c.id));
    agentConversations=list;
    for(const [id,chat] of chatWindows)if(chat.record.kind!=='agent'&&!list.some(c=>c.id===id))closeApp(chat.w.id,{completed:true});
    const signature=JSON.stringify(list);if(signature!==agentManagerSignature){agentManagerSignature=signature;renderConversationManager();}
    if(typeof updateWorkbenchConversations==='function')updateWorkbenchConversations(list);
    if(removed){
      if(typeof loadEnvironments==='function'&&!$('environments').hidden)loadEnvironments();
      if(typeof loadConnectors==='function'&&!$('connectors').hidden)loadConnectors();
    }
    if(preferredId&&typeof preferredId==='string')await openChat(preferredId);
  }catch(e){agentMessage(e.message);}
  finally{if(generation===agentListGeneration&&(!$('agents').hidden||chatWindows.size||typeof updateWorkbenchConversations==='function'||agentConversations.some(c=>c.status==='running')))agentListTimer=setTimeout(loadAgentConversations,3500);}
}
$('agentNew').addEventListener('click',()=>openApp('agentSetup'));
$('agentRefresh').addEventListener('click',()=>loadAgentConversations());
$('agentFilter').addEventListener('change',renderConversationManager);
$('agentSearch').addEventListener('input',async()=>{
  const q=$('agentSearch').value.trim(),generation=++agentSearchGeneration;agentSearchIds=null;renderConversationManager();
  if(q)try{const results=await agentApi('/conversations?q='+encodeURIComponent(q));if(generation===agentSearchGeneration){agentSearchIds=new Set(results.map(c=>c.id));renderConversationManager();}}catch{}
});
$('agentNotify').addEventListener('click',async()=>{if(typeof Notification==='undefined'){chatToast('Notifications système indisponibles. Le bureau affiche les notifications locales.');return;}const result=await Notification.requestPermission();chatToast(result==='granted'?'Notifications activées.':'Notifications du bureau uniquement.');});

function chatUI(id,record){
  const w=chatNode('section','window chat-window');w.id='chat-'+id;w.hidden=true;
  Object.assign(w.dataset,{dynamic:'true',group:'agents',groupLabel:'Conversations',icon:'◈',width:'1100',height:'760'});w.setAttribute('aria-label',record.name);
  w.innerHTML=`
    <div class="titlebar"><div class="window-title"><span>◈</span><span data-role="title"></span></div><div class="controls"><button data-action="min" aria-label="Réduire">−</button><button data-action="max" aria-label="Agrandir">□</button><button data-action="close" aria-label="Fermer">×</button></div></div>
    <div class="chat-shell">
      <header class="chat-top"><div class="chat-identity"><strong data-role="name"></strong><small data-role="identity"></small></div><span class="chat-state" data-role="state"></span><div class="chat-resource-tools"><button class="chat-button" data-role="engineToggle">Moteur</button><button class="chat-button" data-role="environmentToggle">Environnements</button><button class="chat-button" data-role="connectorToggle">Connecteurs</button><button class="chat-button" data-role="filesToggle">Fichiers</button><button class="chat-button" data-role="configToggle">Réglages</button></div><button type="button" class="chat-button chat-activity-icon" data-role="activityHistoryToggle" title="Journal d’activité" aria-label="Journal d’activité" aria-pressed="false" hidden><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg></button><button class="chat-button" data-role="resume" hidden>Reprendre</button><button class="chat-button" data-role="stopRun" hidden>Interrompre</button></header>
      <div class="chat-middle">
        <div class="chat-main"><div class="chat-transcript" data-role="transcript" aria-live="off"></div><button class="chat-jump chat-button" data-role="jump" hidden>↓ Dernier message</button>
          <div class="chat-live-activity" data-role="liveActivity" hidden><span class="chat-activity-dot" aria-hidden="true"></span><span class="chat-activity-copy" role="status"><span data-role="activityLabel"></span><span data-role="activityDetail"></span></span><button type="button" class="chat-button chat-activity-icon" data-role="activityLiveToggle" title="Journal d’activité" aria-label="Journal d’activité" aria-pressed="false" hidden><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg></button></div>
          <div class="chat-compose"><div class="chat-approval" data-role="approval" hidden></div><div class="chat-feedback" data-role="feedback" role="alert" hidden></div><form data-role="form" class="chat-compose-form"><div class="chat-attachments" data-role="attachments" hidden></div><textarea data-role="prompt" aria-label="Message" placeholder="Écris ton message…" maxlength="30000" rows="1"></textarea><div data-role="dictationPreview" class="dictation-preview" hidden></div><div data-role="dictationStrip" class="dictation-strip" hidden><canvas data-role="dictationMeter" class="dictation-meter" width="104" height="28" role="img" aria-label="Niveau du microphone" hidden></canvas><div data-role="dictationStatus" class="dictation-status" role="status" hidden></div></div><div class="chat-compose-tools"><button type="button" class="chat-button chat-compose-icon" data-role="attach" title="Joindre un fichier" aria-label="Joindre un fichier"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.4 11.6l-9 9a6 6 0 0 1-8.5-8.5l10-10a4 4 0 0 1 5.7 5.7l-10 10a2 2 0 0 1-2.8-2.8l9-9"/></svg></button><button type="button" class="chat-button chat-compose-icon" data-role="shared" title="Joindre un fichier partagé (/shared)" aria-label="Joindre un fichier partagé"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/><circle cx="12" cy="12" r="1.5"/><circle cx="8" cy="16" r="1.5"/><circle cx="16" cy="16" r="1.5"/><path d="M11 13l-2 2m4-2 2 2"/></svg></button><input data-role="upload" type="file" multiple hidden><span data-role="model" class="small-copy"></span><span class="toolbar-spacer"></span><button type="button" class="chat-button chat-compose-icon dictation-mic" data-role="dictation" title="Dicter un message" aria-label="Dicter un message"></button><button type="button" class="chat-button chat-compose-icon" data-role="dictationCancel" title="Annuler la dictée" aria-label="Annuler la dictée" hidden><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button><button type="button" class="chat-button chat-compose-icon" data-role="stop" title="Interrompre la réponse de l’IA" aria-label="Interrompre la réponse de l’IA" hidden><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg></button><button type="submit" class="button chat-compose-icon chat-send" data-role="send" title="Envoyer" aria-label="Envoyer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg></button></div></form></div>
        </div>
        <aside class="chat-panel" data-role="panel" hidden><div class="chat-panel-head"><strong data-role="panelTitle"></strong><button class="chat-button" data-role="panelClose" aria-label="Fermer le panneau">×</button></div><div class="chat-panel-content" data-role="panelContent"></div></aside>
      </div>
    </div>`;
  const r=role=>w.querySelector('[data-role="'+role+'"]');
  const chat={id,w,r,record,timer:null,loading:false,signature:'',activitySignature:'',panel:'',draftTimer:null,draftPromise:Promise.resolve(),draftDirty:false,sending:false,initial:true,filePath:'',fileToken:0,panelToken:0,attachments:[],imageCache:new Map()};
  chatWindows.set(id,chat);registerWindow(w);
  w.onShow=()=>refreshChat(chat);
  w.onClose=completed=>{chat.composeObserver?.disconnect();if(typeof cancelDictation==='function')cancelDictation(chat);clearTimeout(chat.timer);clearTimeout(chat.draftTimer);if(!completed&&chat.draftDirty&&!chat.sending)saveChatDraft(chat).catch(()=>{});for(const a of chat.attachments)if(a.preview)URL.revokeObjectURL(a.preview);for(const image of chat.imageCache.values())image.then(url=>URL.revokeObjectURL(url)).catch(()=>{});chatWindows.delete(id);if(typeof workbenchChatClosed==='function')workbenchChatClosed(id);if(agentShareTarget===id){agentShareTarget=null;$('sharedAgentAttach').hidden=true;}};
  r('stopRun').addEventListener('click',async()=>{try{await agentApi(chatPath(id,'stop'),{});refreshChat(chat);}catch(e){chatFeedback(chat,e.message);}});
  r('resume').addEventListener('click',async()=>{try{const note=prompt('Consigne facultative pour reprendre cet agent','');if(note===null)return;await agentApi('/runs/'+chat.id+'/resume',{note});refreshChat(chat);}catch(e){chatFeedback(chat,e.message);}});

  r('jump').addEventListener('click',()=>jumpChat(chat));
  r('transcript').addEventListener('scroll',()=>r('jump').hidden=chatAtBottom(chat));
  r('panelClose').addEventListener('click',()=>closeChatPanel(chat));
  for(const [role,panel] of chatPanels)r(role).addEventListener('click',()=>toggleChatPanel(chat,panel));
  r('prompt').addEventListener('input',()=>{fitChatPrompt(chat);chatFeedback(chat);chat.draftDirty=true;clearTimeout(chat.draftTimer);chat.draftTimer=setTimeout(()=>saveChatDraft(chat).catch(e=>chatFeedback(chat,e.message)),600);});
  r('prompt').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();r('form').requestSubmit();}});
  r('prompt').addEventListener('paste',e=>{const files=[...(e.clipboardData?.files||[])];if(files.length){e.preventDefault();stageChatFiles(chat,files);}});
  r('form').addEventListener('submit',e=>{e.preventDefault();sendChat(chat);});
  r('stop').addEventListener('click',async()=>{try{await agentApi(chatPath(id,'stop'),{});chatFeedback(chat);}catch(e){chatFeedback(chat,e.message);}});
  r('attach').addEventListener('click',()=>r('upload').click());
  r('upload').addEventListener('change',()=>{stageChatFiles(chat,[...r('upload').files]);r('upload').value='';});
  r('shared').addEventListener('click',()=>{agentShareTarget=id;openApp('shared');$('sharedAgentAttach').hidden=false;updateSharedActions();});
  r('form').addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();});
  r('form').addEventListener('drop',e=>{if(e.dataTransfer?.files.length){e.preventDefault();stageChatFiles(chat,[...e.dataTransfer.files]);}});
  if(typeof ResizeObserver==='function'){
    let lastWidth=0;
    chat.composeObserver=new ResizeObserver(entries=>{const width=entries[0]?.contentRect.width;if(width&&width!==lastWidth){lastWidth=width;fitChatPrompt(chat);}});
    chat.composeObserver.observe(r('form'));
  }
  if(typeof bindChatDictation==='function')bindChatDictation(chat);
  renderChatRecord(chat,record);return chat;
}
async function openChat(id){
  let chat=chatWindows.get(id),wasNew=false;if(!chat){const record=await agentApi(chatPath(id));chat=chatWindows.get(id);if(!chat){chat=chatUI(id,record);wasNew=true;}}if(typeof openWorkbenchChat==='function')openWorkbenchChat(chat);else openApp(chat.w.id);requestAnimationFrame(()=>{fitChatPrompt(chat);if(wasNew)jumpChat(chat);});return chat;
}
function chatFeedback(chat,text=''){chat.feedbackKind='operation';chat.r('feedback').textContent=text;chat.r('feedback').hidden=!text;}
function chatAtBottom(chat){const t=chat.r('transcript');return t.scrollHeight-t.scrollTop-t.clientHeight<100;}
function jumpChat(chat){const t=chat.r('transcript');t.scrollTop=t.scrollHeight;chat.r('jump').hidden=true;}
function saveChatDraft(chat){
  clearTimeout(chat.draftTimer);if(!chat.draftDirty||chat.sending)return chat.draftPromise;
  const draft=chat.r('prompt').value;chat.draftDirty=false;
  chat.draftPromise=chat.draftPromise.catch(()=>{}).then(()=>agentApi(chatPath(chat.id,'edit'),{draft})).catch(e=>{chat.draftDirty=true;throw e;});
  return chat.draftPromise;
}
function fitChatPrompt(chat){
  const input=chat.r('prompt');
  if(!input?.clientWidth)return;
  input.style.height='auto';
  input.style.height=input.scrollHeight+'px';
}
function updateChatComposer(chat){
  const r=chat.r,c=chat.record;
  const dictating=chat.dictationPhase&&chat.dictationPhase!=='idle';
  r('send').disabled=!!dictating||chat.sending||!c.accountId||['running','switching','queued'].includes(c.status)||!!c.archived;
  r('send').title=chat.sending?'Envoi…':'Envoyer';r('send').setAttribute('aria-label',r('send').title);r('send').setAttribute('aria-busy',String(chat.sending));
  r('attach').disabled=r('shared').disabled=chat.sending||!!c.archived;
  if(r('dictation'))r('dictation').disabled=chat.sending||!!c.archived||['starting','processing'].includes(chat.dictationPhase);
}
async function sendChat(chat,override){
  if(chat.dictationPhase&&chat.dictationPhase!=='idle')return;
  const text=override??chat.r('prompt').value;
  if((!text.trim()&&!chat.attachments.length)||chat.sending||['running','switching','queued'].includes(chat.record.status)||chat.record.archived)return;
  if(!chat.record.accountId){if(chat.panel!=='engine')toggleChatPanel(chat,'engine');return;}
  chat.sending=true;chatFeedback(chat);clearTimeout(chat.draftTimer);updateChatComposer(chat);renderChatAttachments(chat);
  try{
    await chat.draftPromise.catch(()=>{});
    const paths=[];
    for(const a of chat.attachments){
      if(!a.path){
        let data;
        if(a.sharedPath)data=await agentApi(chatPath(chat.id,'attach-shared'),{path:a.sharedPath});
        else{
          const res=await fetch('/api/agents'+chatPath(chat.id,'upload')+'?name='+encodeURIComponent(a.name),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:a.file});
          data=await res.json();if(!res.ok)throw Error(data.error||'Téléversement impossible.');
        }
        a.path=data.path;
      }
      paths.push('Fichier joint : '+a.path);
    }
    const message=[text.trim()?text:'',paths.join('\n')].filter(Boolean).join('\n\n');
    await agentApi(chatPath(chat.id,'send'),{text:message});
    clearChatAttachments(chat);if(chat.r('prompt').value===text){chat.r('prompt').value='';fitChatPrompt(chat);chat.draftDirty=false;}
    chat.record.status='running';const cached=agentConversations.find(c=>c.id===chat.id);if(cached)cached.status='running';chat.r('stop').hidden=false;await loadAgentConversations();
  }catch(e){chatFeedback(chat,e.message);}finally{chat.sending=false;updateChatComposer(chat);renderChatAttachments(chat);if(chat.draftDirty)saveChatDraft(chat).catch(e=>chatFeedback(chat,e.message));refreshChat(chat);}
}
window.addEventListener('pagehide',()=>{for(const chat of chatWindows.values())if(chat.draftDirty&&!chat.sending){const body=JSON.stringify({draft:chat.r('prompt').value});if(new Blob([body]).size<60000)fetch('/api/agents'+chatPath(chat.id,'edit'),{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:true}).catch(()=>{});}});
async function makeBranch(chat,index,{draft='',send=false}={}){
  const result=await agentApi(chatPath(chat.id,'branch'),{index});
  const branch=await openChat(result.id);if(draft){branch.r('prompt').value=draft;fitChatPrompt(branch);branch.draftDirty=true;await saveChatDraft(branch);}
  await loadAgentConversations();if(send)await sendChat(branch);return branch;
}
function renderChatRecord(chat,c){
  if(!chatWindows.has(chat.id))return;
  const oldResources=JSON.stringify([chat.record.environmentIds,chat.record.connectorGrants,chat.record.excludedEnvironmentIds,chat.record.excludedConnectorIds,chat.record.projectResources]);
  const previousAccount=chat.record.accountId,previousStatus=chat.record.status;chat.record=c;const r=chat.r;if(c.archived&&typeof cancelDictation==='function')cancelDictation(chat);
  r('title').textContent=c.name;r('name').textContent=c.name;chat.w.setAttribute('aria-label',c.name);chat.w.dataset.status=c.approvals?.length?'Autorisation requise':chatStates[c.status]||c.status;
  r('identity').textContent=(c.accountId?c.accountName+' · '+engineLabel(c.provider):'Aucun moteur attribué')+(c.project?' · '+c.project:'');r('state').textContent=chatStates[c.status]||c.status;r('state').dataset.state=c.status;r('state').hidden=['sleeping','running','queued','switching'].includes(c.status);r('state').title=chatStates[c.status]||c.status;
  r('model').textContent=c.accountId?(c.model||'Modèle par défaut'):'Choisir un moteur';r('model').title=r('model').textContent;updateChatComposer(chat);r('prompt').disabled=!!c.archived;r('stop').hidden=!['running','queued'].includes(c.status);
  if(c.kind==='agent'){
    r('form').hidden=true;r('resume').hidden=!['interrupted','error','cancelled'].includes(c.status)||!c.accountId;
    r('stop').hidden=true;r('stopRun').hidden=!['running','queued'].includes(c.status);r('configToggle').hidden=true;
    r('engineToggle').hidden=['queued','running','completed'].includes(c.status);
  }
  if(chat.initial){r('prompt').value=c.draft||'';fitChatPrompt(chat);chat.initial=false;}
  renderChatActivity(chat);
  const signature=JSON.stringify([c.messages,c.partial,c.status,c.error,c.archived,c.accountId]);
  if(chat.signature!==signature){
    const bottom=chatAtBottom(chat)||!chat.signature;const transcript=r('transcript'),scrollTop=transcript.scrollTop;transcript.replaceChildren();
    if(!c.messages.length)transcript.append(chatNode('div','chat-welcome',c.kind==='agent'?'Cette exécution autonome est en attente.':'Que veux-tu faire aujourd’hui ?'));
    const messages=c.messages||[];
    for(let i=0;i<messages.length;i++){
      const m=messages[i],box=chatNode('article','chat-message '+m.role),footer=chatNode('div','chat-message-meta'),actions=chatNode('div','chat-message-actions');
      const detail=chatNode('small','chat-message-detail',[m.role==='assistant'?(m.engine?.name||(c.accountId?engineLabel(c.provider):'Agent')):'',m.at?new Date(m.at).toLocaleString('fr-CA',{dateStyle:'short',timeStyle:'short'}):''].filter(Boolean).join(' · '));
      box.append(m.role==='user'?renderUserMessage(chat,m.text):renderChatMarkdown(m.text,chat.id));actions.append(managerAction('Copier',()=>chatCopy(m.text)),managerAction('Branche',()=>makeBranch(chat,i+1)));
      if(m.role==='assistant')actions.append(managerAction('Mémoriser',async()=>{if(confirm('Ajouter cette réponse à la mémoire permanente de cette conversation ?'))await editChat(chat.id,{memory:(chat.record.memory+'\n\n'+m.text).trim().slice(0,20000)});}));
      if(m.role==='user')actions.append(managerAction('Modifier',()=>makeBranch(chat,i,{draft:m.text})));
      else {const previous=messages.slice(0,i).findLastIndex(x=>x.role==='user');if(previous>=0)actions.append(managerAction('Régénérer',async()=>{if(confirm('Relancer ce message dans une nouvelle branche ? Des commandes peuvent être exécutées à nouveau.'))await makeBranch(chat,previous,{draft:messages[previous].text,send:true});}));}
      footer.append(actions,detail);box.append(footer);transcript.append(box);
    }
    if(c.partial){const partial=chatNode('article','chat-message assistant');partial.append(renderChatMarkdown(c.partial,chat.id));transcript.append(partial);}
    if(c.error){const box=chatNode('div','chat-error',c.error);const previous=messages.findLastIndex(x=>x.role==='user');if(previous>=0&&c.status!=='running')box.append(managerAction('Réessayer dans une branche',async()=>{if(confirm('Réessayer ce message dans une nouvelle branche ?'))await makeBranch(chat,previous,{draft:messages[previous].text,send:true});}));transcript.append(box);}
    if(!c.accountId&&c.kind!=='agent')transcript.append(chatNode('div','chat-error','L’historique et les fichiers sont conservés. Attribue un moteur pour poursuivre.'),managerAction('Choisir un moteur',()=>{if(chat.panel!=='engine')toggleChatPanel(chat,'engine');}));
    if(c.archived)transcript.append(chatNode('div','chat-error','Conversation archivée.'),managerAction('Restaurer',()=>editChat(chat.id,{archived:false})));
    chat.signature=signature;if(bottom)jumpChat(chat);else {transcript.scrollTop=scrollTop;r('jump').hidden=false;}
  }
  renderChatApproval(chat);
  const newResources=JSON.stringify([c.environmentIds,c.connectorGrants,c.excludedEnvironmentIds,c.excludedConnectorIds,c.projectResources]);
  if(oldResources!==newResources&&['environments','connectors'].includes(chat.panel)){chat.panelToken++;if(chat.panel==='environments')renderChatEnvironments(chat);else renderChatConnectors(chat);}
  if(chat.panel==='activity')renderActivity(chat);
  if(chat.panel==='engine'&&!chat.changingEngine){
    if(!chat.enginePanel||previousAccount!==c.accountId)renderEnginePanel(chat);
    else {chat.enginePanel.sync();refreshEngineQuota(chat,previousStatus==='running'&&c.status!=='running');}
  }
  updateDock();if(typeof updateWorkbenchChat==='function')updateWorkbenchChat(chat);
}
async function refreshChat(chat){
  if(!chatWindows.has(chat.id)||chat.loading)return;
  clearTimeout(chat.timer);chat.loading=true;
  try{const record=await agentApi(chatPath(chat.id));if(chatWindows.get(chat.id)===chat){if(chat.feedbackKind==='connection')chatFeedback(chat);renderChatRecord(chat,record);}}
  catch(e){if(chat.r('feedback').hidden||chat.feedbackKind==='connection'){chatFeedback(chat,e.message);chat.feedbackKind='connection';}}
  finally{chat.loading=false;if(chatWindows.get(chat.id)===chat)chat.timer=setTimeout(()=>refreshChat(chat),chat.record.status==='running'?900:chat.w.hidden?5000:3000);}
}
const chatPanels=[['activityLiveToggle','activity'],['activityHistoryToggle','activity'],['engineToggle','engine'],['environmentToggle','environments'],['connectorToggle','connectors'],['filesToggle','files'],['configToggle','config']];
function closeChatPanel(chat){
  chat.panel='';chat.enginePanel=null;chat.panelToken++;chat.r('panel').hidden=true;
  for(const [role] of chatPanels)chat.r(role).setAttribute('aria-pressed','false');
}
function toggleChatPanel(chat,panel){
  if(chat.panel===panel&&!chat.r('panel').hidden){closeChatPanel(chat);return;}
  chat.panel=panel;chat.enginePanel=null;chat.panelToken++;chat.r('panel').hidden=false;chat.r('panelTitle').textContent={activity:'Journal d’activité',files:'Dossier de travail',config:'Réglages',engine:'Moteur',environments:'Environnements autorisés',connectors:'Connecteurs autorisés'}[panel];
  for(const [role,name] of chatPanels)chat.r(role).setAttribute('aria-pressed',String(name===panel));
  if(panel==='activity'){chat.activitySignature='';renderActivity(chat);}
  if(panel==='files')loadChatFiles(chat,'');
  if(panel==='config')renderChatConfig(chat);
  if(panel==='engine')renderEnginePanel(chat);
  if(panel==='environments')renderChatEnvironments(chat);
  if(panel==='connectors')renderChatConnectors(chat);
}
const engineEffortLabels={none:'Aucun',minimal:'Minimal',low:'Faible',medium:'Moyen',high:'Élevé',xhigh:'Très élevé',max:'Maximal'};
const engineLocked=chat=>chat.sending||chat.changingEngine||['running','switching','queued'].includes(chat.record.status);
const enginePanelCurrent=(chat,state)=>chat.panel==='engine'&&chat.enginePanel===state&&chat.panelToken===state.token&&chat.record.accountId===state.accountId;
function engineOption(select,value,label){const option=chatNode('option','',label);option.value=value;select.append(option);return option;}
function engineSection(panel,title){const section=chatNode('section','engine-section');section.append(chatNode('h3','',title));panel.append(section);return section;}
function enginePanelNotice(root,text='',error=false){root.textContent=text;root.hidden=!text;root.classList.toggle('engine-notice-error',error);}
async function renderEnginePanel(chat){
  const c=chat.record,panel=chat.r('panelContent'),state={token:chat.panelToken,accountId:c.accountId,provider:c.provider,quotaNext:0,quotaPending:false,quotaData:null};
  chat.enginePanel=state;panel.replaceChildren();
  const accountSection=engineSection(panel,'Compte IA'),select=chatNode('select','engine-account-select'),notice=chatNode('div','engine-notice');
  select.setAttribute('aria-label','Compte utilisé');accountSection.append(select);
  engineOption(select,c.accountId||'',c.accountId?c.accountName+' · '+engineLabel(c.provider):'Choisir un compte');select.value=c.accountId||'';select.disabled=true;
  const apply=chatButton('Changer de compte',async()=>{
    if(!select.value||select.value===chat.record.accountId||engineLocked(chat))return;
    if(c.accountId&&!confirm('Changer de moteur ? Les fichiers et l’historique restent en place. La prochaine réponse utilisera une nouvelle session native.'))return;
    chat.changingEngine=true;state.sync();enginePanelNotice(notice,'Transfert de la conversation…');
    let success=false;
    try{
      await saveChatDraft(chat).catch(()=>{});
      const record=await agentApi(chatPath(chat.id,'switch-engine'),{accountId:select.value});
      success=true;renderChatRecord(chat,record);await loadAgentConversations();chatFeedback(chat);chatToast('Moteur changé.');
    }catch(e){if(enginePanelCurrent(chat,state))enginePanelNotice(notice,e.message,true);}
    finally{chat.changingEngine=false;if(chat.panel==='engine'){if(success||chat.enginePanel!==state)renderEnginePanel(chat);else state.sync();}}
  },'button');
  apply.hidden=true;
  const management=chatButton('Gérer les comptes IA',()=>openApp('aiAccounts'));management.className='chat-button engine-text-button';
  accountSection.append(apply,notice,management);
  state.sync=()=>{
    const locked=engineLocked(chat);select.disabled=locked||!state.accountsReady;
    apply.hidden=!select.value||select.value===chat.record.accountId;apply.disabled=locked;
    state.modelSync?.();
    if(state.lockNotice)enginePanelNotice(state.lockNotice,locked?'Modifications disponibles après le tour en cours.':'');
  };
  select.addEventListener('change',()=>{enginePanelNotice(notice);state.sync();});
  state.lockNotice=chatNode('div','engine-notice');panel.append(state.lockNotice);
  if(c.accountId)renderModelSettings(chat,engineSection(panel,'Modèle et raisonnement'),c,state);
  const quotas=engineSection(panel,'Quota du compte');
  if(c.provider==='codex'&&c.accountId){
    const title=quotas.children[0],heading=chatNode('div','engine-section-heading');
    heading.append(title);state.quotaRefresh=chatButton('↻',()=>refreshEngineQuota(chat,true));state.quotaRefresh.title='Actualiser le quota';state.quotaRefresh.setAttribute('aria-label','Actualiser le quota');heading.append(state.quotaRefresh);quotas.append(heading);
    state.quotaBody=chatNode('div','engine-quota-list');state.quotaStatus=chatNode('small','engine-quota-status','Chargement du quota…');quotas.append(state.quotaBody,state.quotaStatus);
    refreshEngineQuota(chat,true);
  }else quotas.append(chatNode('p','small-copy',c.accountId?'Le quota d’abonnement Claude n’est pas accessible directement par cette intégration.':'Choisis un compte pour voir son quota.'));
  if(c.engineHistory?.length){
    const history=chatNode('details','engine-history'),summary=chatNode('summary','','Historique des moteurs');history.append(summary);
    for(const item of c.engineHistory.slice().reverse())history.append(chatNode('p','small-copy',item.name+' · '+engineLabel(item.provider)+' — '+new Date(item.at).toLocaleString('fr-CA')));
    panel.append(history);
  }
  state.sync();
  try{
    const accounts=await agentApi('/accounts');if(!enginePanelCurrent(chat,state))return;
    for(const a of accounts.filter(a=>a.id!==c.accountId&&!['deleting','preparing','new','error'].includes(a.state)))engineOption(select,a.id,a.name+' · '+engineLabel(a.provider));
    state.accountsReady=true;state.sync();
  }catch(e){if(enginePanelCurrent(chat,state))enginePanelNotice(notice,'Comptes indisponibles : '+e.message,true);}
}
function engineQuotaPeriod(minutes,fallback){
  if(!Number.isFinite(minutes)||minutes<=0)return fallback;
  if(minutes>=1440)return (minutes/1440).toLocaleString('fr-CA',{maximumFractionDigits:1})+' j';
  if(minutes>=60)return (minutes/60).toLocaleString('fr-CA',{maximumFractionDigits:1})+' h';
  return minutes+' min';
}
function renderEngineQuota(root,data){
  root.replaceChildren();
  for(const [key,fallback] of [['primary','Quota principal'],['secondary','Quota secondaire']]){
    const q=data?.[key];if(!q||!Number.isFinite(q.usedPercent))continue;
    const used=Math.max(0,Math.min(100,q.usedPercent)),remaining=100-used,card=chatNode('div','engine-quota-card'),line=chatNode('div','engine-quota-top');
    const format=n=>n.toLocaleString('fr-CA',{maximumFractionDigits:1})+' %';
    line.append(chatNode('strong','',engineQuotaPeriod(q.windowDurationMins,fallback)),chatNode('strong','engine-quota-remaining',format(remaining)+' restant'));
    const meter=chatNode('progress','engine-quota-meter');meter.max=100;meter.value=remaining;meter.dataset.level=used>=95?'critical':used>=75?'warning':'normal';meter.setAttribute('aria-label',fallback+' restant');meter.setAttribute('aria-valuetext',format(remaining)+' restant');
    card.append(line,meter,chatNode('small','',format(used)+' utilisé'));
    if(Number.isFinite(q.resetsAt)&&q.resetsAt>0)card.append(chatNode('small','engine-quota-reset','Réinitialisation : '+new Date(q.resetsAt*1000).toLocaleString('fr-CA',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})));
    root.append(card);
  }
  if(!root.children.length)root.append(chatNode('p','small-copy','Aucune limite chiffrée renvoyée par le compte.'));
}
async function refreshEngineQuota(chat,force=false){
  const state=chat.enginePanel;
  if(!state||!state.quotaBody||!enginePanelCurrent(chat,state)||chat.w.hidden||document.hidden||(!force&&Date.now()<state.quotaNext))return;
  if(state.quotaPending){if(force)state.quotaAgain=true;return;}
  state.quotaPending=true;state.quotaRefresh.disabled=true;
  if(!state.quotaData)state.quotaStatus.textContent='Chargement du quota…';
  try{
    const result=await agentApi('/accounts/'+state.accountId+'/quota');
    if(!enginePanelCurrent(chat,state))return;
    state.quotaData=result;state.quotaAt=Date.now();renderEngineQuota(state.quotaBody,result);
    state.quotaStatus.textContent='Actualisé à '+new Date(state.quotaAt).toLocaleTimeString('fr-CA',{hour:'2-digit',minute:'2-digit',second:'2-digit'})+' · toutes les 30 s';
    state.quotaStatus.title='Valeurs déclarées par le compte Codex.';
  }catch(e){
    if(!enginePanelCurrent(chat,state))return;
    if(!state.quotaData)state.quotaBody.replaceChildren(chatNode('p','small-copy','Quota indisponible.'));
    state.quotaStatus.textContent=state.quotaAt?'Dernière mesure à '+new Date(state.quotaAt).toLocaleTimeString('fr-CA',{hour:'2-digit',minute:'2-digit'})+' · actualisation impossible':'Actualisation impossible · réessaie.';
    state.quotaStatus.title=e.message;
  }finally{state.quotaPending=false;state.quotaNext=state.quotaAgain?0:Date.now()+30000;state.quotaAgain=false;state.quotaRefresh.disabled=false;}
}
function renderChatApproval(chat){
  const root=chat.r('approval'),p=chat.record.approvals?.[0];
  if(!p){root.hidden=true;root.replaceChildren();chat.approvalId=null;return;}
  if(chat.approvalId===p.id)return;
  chat.approvalId=p.id;root.hidden=false;root.replaceChildren(chatNode('strong','','Autorisation requise'),chatNode('div','approval-message',p.message));
  chatToast(chat.record.name+' — Autorisation requise',true);
  const fields=[];
  const form=chatNode('form','approval-form');
  for(const [key,definition] of Object.entries(p.schema.properties||{})){
    const wrap=chatNode('label','chat-field',definition.title||definition.description||key);
    const choices=definition.enum||definition.oneOf?.map(x=>x.const);
    let input;
    if(choices){
      input=chatNode('select');const empty=chatNode('option','','Choisir…');empty.value='';input.append(empty);
      for(const [i,value] of choices.entries()){const opt=chatNode('option','',definition.enumNames?.[i]||definition.oneOf?.[i]?.title||String(value));opt.value=String(i);input.append(opt);}
      if(definition.default!==undefined&&choices.includes(definition.default))input.value=String(choices.indexOf(definition.default));
      input.required=true;fields.push({key,value:()=>input.value===''?undefined:choices[Number(input.value)]});
    }else{
      input=chatNode('input');input.type=definition.type==='boolean'?'checkbox':['integer','number'].includes(definition.type)?'number':'text';input.required=definition.type!=='boolean'&&(p.schema.required||[]).includes(key);if(input.type==='number')input.step=definition.type==='integer'?'1':'any';if(input.type==='text')input.maxLength=definition.maxLength||4000;if(definition.default!==undefined){if(input.type==='checkbox')input.checked=!!definition.default;else input.value=String(definition.default);}
      fields.push({key,value:()=>input.type==='checkbox'?input.checked:input.value===''?undefined:input.type==='number'?Number(input.value):input.value});
    }
    wrap.append(input);form.append(wrap);
  }
  const reply=async action=>{
    try{
      const content=Object.fromEntries(fields.map(f=>[f.key,f.value()]).filter(([,v])=>v!==undefined));
      await agentApi(chatPath(chat.id,'approval'),{id:p.id,action,...(action==='accept'?{content}:{})});
      root.hidden=true;chatFeedback(chat);await refreshChat(chat);if(typeof refreshWorkbench==='function')refreshWorkbench({render:false});
    }catch(e){chatFeedback(chat,e.message);}
  };
  const buttons=chatNode('div','ai-actions'),yes=chatNode('button','button','Confirmer le choix');yes.type='submit';
  buttons.append(yes,chatButton('Refuser',()=>reply('decline'),'button secondary'));form.append(buttons);
  form.addEventListener('submit',e=>{e.preventDefault();reply('accept');});root.append(form);
}
function chatActivityText(c){
  if(c.approvals?.length)return ['Autorisation requise',''];
  if(c.status==='queued')return ['En attente d’exécution',''];
  if(c.status==='switching')return ['Changement de moteur',''];
  const a=c.currentActivity;
  if(!a)return [c.partial?'Réponse en cours…':'En attente du moteur…',''];
  const labels={'Outil · Bash':'Commande locale','Outil · Read':'Lecture de fichier','Outil · Edit':'Modification de fichier','Outil · Write':'Écriture de fichier','Outil · Glob':'Recherche de fichiers','Outil · Grep':'Recherche dans les fichiers','Outil · WebSearch':'Recherche Web','Outil · WebFetch':'Consultation Web'};
  const label=labels[a.label]||a.label||'Utilisation d’un outil';
  let detail='';
  if(a.label==='Commande locale'||a.label?.startsWith('Commande · '))detail=a.detail;
  else if(labels[a.label]){
    try{const input=JSON.parse(a.detail);detail=input.command||input.file_path||input.pattern||input.query||input.url||'';}catch{}
  }else if(a.label==='Recherche Web')detail=a.detail;
  const compact=value=>String(value||'').replace(/\s+/g,' ').trim().slice(0,160);
  return [compact(label),compact(detail)];
}
function renderChatActivity(chat){
  const {record:c,r}=chat,active=['running','queued','switching'].includes(c.status),hasJournal=!!(c.activity?.length||c.usage);
  const strip=r('liveActivity'),changed=strip.hidden===active,atBottom=changed&&chatAtBottom(chat);
  strip.hidden=!active;strip.dataset.waiting=String(!!c.approvals?.length||c.status==='queued');
  r('activityLiveToggle').hidden=!active;
  r('activityHistoryToggle').hidden=active||!hasJournal;
  if(active){
    const [label,detail]=chatActivityText(c);
    for(const [role,value] of [['activityLabel',label],['activityDetail',detail]]){
      const node=r(role);if(node.textContent!==value)node.textContent=value;node.title=value;node.hidden=!value;
    }
  }
  if(atBottom)jumpChat(chat);
}
function renderActivity(chat){
  const c=chat.record,signature=JSON.stringify([c.activity,c.usage]);if(signature===chat.activitySignature)return;chat.activitySignature=signature;
  const panel=chat.r('panelContent'),openKeys=new Set([...panel.querySelectorAll('details[open]')].map(d=>d.dataset.key));panel.replaceChildren();
  if(!c.activity?.length)panel.append(chatNode('p','small-copy','Les commandes et appels d’outils apparaissent ici.'));
  const checklist=c.activity?.findLast(item=>item.tasks?.length)?.tasks;
  if(checklist){const completed=checklist.filter(t=>t.completed).length;panel.append(chatNode('h3','','Tâches · '+completed+'/'+checklist.length));const progress=chatNode('progress');progress.max=checklist.length;progress.value=completed;panel.append(progress);for(const task of checklist)panel.append(chatNode('p','task-checklist',(task.completed?'✓ ':task.active?'● ':'○ ')+task.text));}
  for(const [i,a] of [...(c.activity||[])].reverse().entries()){
    const details=chatNode('details','activity-item');details.dataset.key=(a.key||String(i))+'-'+a.at;details.open=openKeys.has(details.dataset.key);
    const summary=chatNode('summary','',({running:'●',completed:'✓',error:'!',interrupted:'■'}[a.state]||'•')+' '+a.label);summary.dataset.state=a.state;details.append(summary);
    details.append(chatNode('small','',new Date(a.at).toLocaleTimeString('fr-CA')+' · '+Math.max(0,(a.updatedAt-a.at)/1000).toFixed(1)+' s'));
    if(a.detail)details.append(chatCode(a.detail,''));if(a.result)details.append(chatCode(a.result,'Résultat'));panel.append(details);
  }
  if(c.usage){const text=Object.entries(c.usage).filter(([,v])=>typeof v==='number').map(([k,v])=>k.replaceAll('_',' ')+': '+v.toLocaleString('fr-CA')).join('\n');panel.append(chatNode('h3','','Utilisation du dernier tour (déclarée)'),chatNode('pre','',text));if(c.usage.models)for(const [model,usage] of Object.entries(c.usage.models))panel.append(chatNode('p','small-copy',model+(usage.contextWindow?' · fenêtre maximale '+usage.contextWindow.toLocaleString('fr-CA')+' jetons':'')));}
}
const chatImageExt=path=>{const ext=path.split('.').at(-1).toLowerCase();return ['png','jpg','jpeg','webp','gif','bmp','avif'].includes(ext)?(ext==='jpg'?'jpeg':ext):null;};
function clearChatAttachments(chat){for(const a of chat.attachments)if(a.preview)URL.revokeObjectURL(a.preview);chat.attachments=[];renderChatAttachments(chat);}
function renderChatAttachments(chat){
  const root=chat.r('attachments');root.replaceChildren();root.hidden=!chat.attachments.length;
  for(const a of chat.attachments){
    const item=chatNode('div','chat-attachment');
    if(a.preview){const image=chatNode('img');image.src=a.preview;image.alt=a.name;item.append(image);}
    else item.append(chatNode('span','chat-attachment-icon','▤'));
    const name=chatNode('span','chat-attachment-name',a.name);name.title=a.name;
    const remove=chatButton('×',()=>{chat.attachments=chat.attachments.filter(x=>x!==a);if(a.preview)URL.revokeObjectURL(a.preview);chatFeedback(chat);renderChatAttachments(chat);});
    remove.setAttribute('aria-label','Retirer '+a.name);remove.disabled=chat.sending;
    item.append(name,remove);root.append(item);
  }
}
function stageChatFiles(chat,files){
  if(chat.sending||chat.record.archived)return;
  chatFeedback(chat);
  for(const file of files){
    if(file.size>8*1024*1024){chatFeedback(chat,'Maximum 8 Mio par fichier : '+file.name);continue;}
    if(chat.attachments.length>=20){chatFeedback(chat,'Maximum 20 pièces jointes par message.');break;}
    const name=(file.name||('image-'+Date.now()+'.png')).replace(/[\u0000-\u001f\u007f]/g,'_');
    const imageType=chatImageExt(name);
    chat.attachments.push({file,name,preview:imageType?URL.createObjectURL(new Blob([file],{type:'image/'+imageType})):null});
  }
  renderChatAttachments(chat);
}
function openChatImage(src,name){
  const dialog=$('chatImageViewer'),image=$('chatImageFull'),download=$('chatImageDownload');
  $('chatImageTitle').textContent=name;image.alt=name;image.src=src;download.href=src;download.download=name;
  if(!dialog.open)dialog.showModal();
}
$('chatImageClose').addEventListener('click',()=>$('chatImageViewer').close());
$('chatImageViewer').addEventListener('click',e=>{if(e.target===$('chatImageViewer'))$('chatImageViewer').close();});
$('chatImageViewer').addEventListener('close',()=>{$('chatImageFull').removeAttribute('src');$('chatImageDownload').removeAttribute('href');});
function renderUserMessage(chat,text){
  const lines=String(text||'').split('\n'),body=chatNode('div','chat-user-content'),attachments=[];
  const copy=lines.filter(line=>{const match=/^Fichier joint : (attachments\/[^/\r\n]+)$/.exec(line);if(!match)return true;attachments.push(match[1]);return false;}).join('\n').trim();
  if(copy)body.append(renderChatMarkdown(copy,chat.id));
  if(attachments.length){
    const gallery=chatNode('div','chat-sent-attachments');body.append(gallery);
    for(const path of attachments){
      const wrap=chatNode('div','chat-sent-attachment'),url='/api/agents'+chatPath(chat.id,'download')+'?path='+encodeURIComponent(path),type=chatImageExt(path),name=path.split('/').at(-1);
      const link=chatNode('a','chat-sent-file',name);link.href=url;link.download=name;
      if(type){
        wrap.className+=' is-image';
        let src;
        const preview=chatButton('',()=>{if(src)openChatImage(src,name);},'chat-sent-preview'),image=chatNode('img','chat-sent-image');
        preview.setAttribute('aria-label','Agrandir '+name);preview.title='Agrandir '+name;preview.hidden=true;image.alt=name;preview.append(image);wrap.append(preview);
        image.onload=()=>{preview.hidden=false;link.hidden=true;};
        image.onerror=()=>{preview.hidden=true;link.hidden=false;};
        if(!chat.imageCache.has(path)){
          const pending=fetch(url).then(async r=>{if(!r.ok)throw Error('Image indisponible');return URL.createObjectURL(new Blob([await r.arrayBuffer()],{type:'image/'+type}));});
          chat.imageCache.set(path,pending);pending.catch(()=>{if(chat.imageCache.get(path)===pending)chat.imageCache.delete(path);});
        }
        chat.imageCache.get(path).then(value=>{src=value;image.src=value;}).catch(()=>{preview.hidden=true;});
      }
      wrap.append(link);gallery.append(wrap);
    }
  }
  return body;
}
async function attachSharedToAgent(){
  const chat=chatWindows.get(agentShareTarget);if(!chat||chat.sending||chat.record.archived)return;
  const items=selectedShared().filter(f=>f.type==='file');if(!items.length)return;
  for(const item of items){
    if(chat.attachments.length>=20){chatFeedback(chat,'Maximum 20 pièces jointes par message.');break;}
    if(item.size>8*1024*1024){chatFeedback(chat,'Maximum 8 Mio par fichier : '+item.name);continue;}
    chat.attachments.push({name:item.name,sharedPath:sharedChild(sharedFolder,item.name)});
  }
  renderChatAttachments(chat);agentShareTarget=null;$('sharedAgentAttach').hidden=true;minimizeApp('shared');openApp(chat.w.id);
}
$('sharedAgentAttach').addEventListener('click',attachSharedToAgent);
async function loadChatFiles(chat,path){
  const request=++chat.fileToken,panel=chat.r('panelContent');chat.filePath=path;
  panel.replaceChildren(chatNode('p','small-copy','Chargement du dossier…'));
  try{
    const files=await agentApi(chatPath(chat.id,'files')+'?path='+encodeURIComponent(path));
    if(request!==chat.fileToken||chat.panel!=='files')return;
    panel.replaceChildren();const toolbar=chatNode('div','chat-file-toolbar');toolbar.append(chatButton('↑ Dossier parent',()=>loadChatFiles(chat,path.split('/').slice(0,-1).join('/'))),chatButton('Actualiser',()=>loadChatFiles(chat,path)),chatButton('Terminal',()=>openChatTerminal(chat)),chatButton('Diff Git',async()=>{try{const diff=await agentApi(chatPath(chat.id,'diff'));if(chat.panel==='files'){panel.replaceChildren(chatButton('← Fichiers',()=>loadChatFiles(chat,path)),chatCode(diff.text||'Aucun changement Git détecté.','diff'));}}catch(e){chatFeedback(chat,e.message);}}));panel.append(chatNode('h3','','Dossier de la conversation'),chatNode('p','small-copy','Fichiers de travail persistants, conservés même si tu changes de moteur.'));
    if(chat.record.projectId)toolbar.append(chatButton('Fichiers du projet',()=>wbProjectNav(chat.record.projectId,'Fichiers')));
    panel.append(toolbar,chatNode('p','small-copy','/ '+path));
    if(!files.length)panel.append(chatNode('p','empty-env','Dossier vide.'));
    for(const f of files.sort((a,b)=>Number(b.type==='directory')-Number(a.type==='directory')||a.name.localeCompare(b.name))){
      const relative=(path?path+'/':'')+f.name,row=chatNode('div','chat-file-row');const name=chatButton((f.type==='directory'?'▸ ':'')+f.name,()=>f.type==='directory'?loadChatFiles(chat,relative):previewChatFile(chat,relative));row.append(name);
      if(f.type==='file'){const a=chatNode('a','chat-button','↓');a.href='/api/agents'+chatPath(chat.id,'download')+'?path='+encodeURIComponent(relative);a.download=f.name;row.append(a);}
      panel.append(row);
    }
  }catch(e){if(chat.panel==='files')panel.replaceChildren(chatNode('p','chat-error',e.message),chatButton('Réessayer',()=>loadChatFiles(chat,path)));}
}
async function previewChatFile(chat,path){
  const panel=chat.r('panelContent'),url='/api/agents'+chatPath(chat.id,'download')+'?path='+encodeURIComponent(path);
  panel.replaceChildren(chatButton('← Fichiers',()=>loadChatFiles(chat,chat.filePath)),chatNode('strong','',path));
  try{
    const res=await fetch(url);if(!res.ok)throw Error((await res.json()).error||'Fichier indisponible.');
    const ext=path.split('.').at(-1).toLowerCase();
    if(['png','jpg','jpeg','webp','gif'].includes(ext)){const href=URL.createObjectURL(await res.blob()),img=chatNode('img','chat-file-preview');img.alt=path;img.src=href;img.onload=img.onerror=()=>URL.revokeObjectURL(href);panel.append(img);}
    else if(['txt','md','json','js','ts','py','sh','css','html','xml','csv','log','yaml','yml','conf','ini'].includes(ext)){const text=await res.text();panel.append(ext==='md'?renderChatMarkdown(text.slice(0,100000),chat.id):chatCode(text.slice(0,100000),ext));}
    else if(ext==='pdf'){const href=URL.createObjectURL(new Blob([await res.arrayBuffer()],{type:'application/pdf'}));const a=chatNode('a','button secondary','Ouvrir le PDF');a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.addEventListener('click',()=>setTimeout(()=>URL.revokeObjectURL(href),60000),{once:true});panel.append(a);}
    else panel.append(chatNode('p','small-copy','Prévisualisation non disponible pour ce format.'));
    const a=chatNode('a','button secondary','Télécharger');a.href=url;a.download=path.split('/').at(-1);panel.append(a);
  }catch(e){panel.append(chatNode('p','chat-error',e.message));}
}
function openChatTerminal(chat){const c=chat.record;if(!c.accountId){chatFeedback(chat,'Choisis un moteur pour ouvrir le terminal.');return;}openTerminal({id:'ai-'+c.accountId,name:c.name},'mkdir -p '+c.workspace+' && cd '+c.workspace);}
function chatField(panel,label,value,tag='input'){const wrap=chatNode('label','chat-field',label),field=chatNode(tag);field.value=value||'';wrap.append(field);panel.append(wrap);return field;}
function chatSaveButton(chat,label,changes){
  const button=chatButton(label,async()=>{
    button.disabled=true;
    try{const patch=changes();if(!patch)throw Error('Les ressources ne sont pas disponibles. Réessaie.');await editChat(chat.id,patch);chatFeedback(chat);chatToast('Modifications enregistrées.');}
    catch(e){chatFeedback(chat,e.message);}
    finally{button.disabled=false;}
  },'button');return button;
}
async function renderModelSettings(chat,panel,c,state){
  const model=chatField(panel,'Modèle','','select'),manual=chatField(panel,'Identifiant du modèle',c.model),effort=chatField(panel,'Effort de raisonnement','','select'),notice=chatNode('div','engine-notice');
  manual.maxLength=100;manual.placeholder='Identifiant exact du modèle';manual.parentElement.hidden=true;
  const custom='__custom__';
  let models=[],ready=false,saving=false;
  const fallbackEfforts=c.provider==='codex'?['none','minimal','low','medium','high','xhigh']:['low','medium','high','xhigh','max'];
  const chosenModel=()=>model.value===custom?manual.value.trim():model.value;
  const chosenEntry=()=>models.find(m=>m.id===chosenModel()||(model.value===''&&m.isDefault));
  const chosenEffort=()=>effort.value;
  const apply=chatButton('Appliquer les réglages',async()=>{
    if(apply.disabled||engineLocked(chat))return;
    saving=true;state.modelSync();enginePanelNotice(notice);
    try{await editChat(chat.id,{model:chosenModel(),effort:chosenEffort()});if(enginePanelCurrent(chat,state)){chatFeedback(chat);enginePanelNotice(notice,'Enregistré. Appliqué au prochain message.');}}
    catch(e){if(enginePanelCurrent(chat,state))enginePanelNotice(notice,e.message,true);}
    finally{saving=false;if(enginePanelCurrent(chat,state))state.modelSync();}
  },'button');
  const hint=chatNode('small','engine-field-hint');panel.append(hint,apply,notice);
  function setEfforts(value){
    const entry=chosenEntry(),available=Array.isArray(entry?.efforts)?entry.efforts:fallbackEfforts;
    effort.replaceChildren();
    engineOption(effort,'',entry?.defaultEffort?'Par défaut · '+(engineEffortLabels[entry.defaultEffort]||entry.defaultEffort):'Par défaut du moteur');
    for(const level of available)if(Object.hasOwn(engineEffortLabels,level))engineOption(effort,level,engineEffortLabels[level]);
    effort.value=available.includes(value)?value:'';
    if(value&&!available.includes(value))enginePanelNotice(notice,'Cet effort n’est pas proposé pour le modèle sélectionné. Utilise le réglage par défaut.');
  }
  state.modelSync=()=>{
    const locked=engineLocked(chat)||saving||!ready;
    model.disabled=effort.disabled=manual.disabled=locked;manual.parentElement.hidden=model.value!==custom;
    const valid=model.value!==custom||/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,99}$/.test(manual.value.trim());
    apply.disabled=locked||!valid||(chosenModel()===(chat.record.model||'')&&chosenEffort()===(chat.record.effort||''));
  };
  model.addEventListener('change',()=>{enginePanelNotice(notice);setEfforts(effort.value);state.modelSync();});
  manual.addEventListener('input',()=>{enginePanelNotice(notice);setEfforts(effort.value);state.modelSync();});
  effort.addEventListener('change',()=>{enginePanelNotice(notice);state.modelSync();});
  engineOption(model,'','Chargement des modèles…');engineOption(effort,'','Par défaut');state.modelSync();
  try{
    models=c.provider==='codex'?await agentApi('/accounts/'+c.accountId+'/models'):[
      {id:'sonnet',name:'Claude Sonnet'},{id:'opus',name:'Claude Opus'},{id:'haiku',name:'Claude Haiku'}];
    if(!enginePanelCurrent(chat,state))return;
    if(!Array.isArray(models))throw Error('Catalogue indisponible.');
    hint.textContent=c.provider==='codex'?'Catalogue du client Codex. L’accès dépend de ton abonnement.':'Alias du client Claude Code. L’accès dépend de ton abonnement.';
  }catch(e){if(!enginePanelCurrent(chat,state))return;models=[];hint.textContent='Catalogue indisponible. Choisis le modèle par défaut ou saisis un identifiant.';hint.title=e.message;}
  const current=chat.record.model||'',defaultModel=models.find(m=>m.isDefault);
  model.replaceChildren();engineOption(model,'',defaultModel?'Par défaut · '+defaultModel.name:'Par défaut du moteur');
  for(const m of models)if(m.id&&m.id!==custom)engineOption(model,m.id,m.name||m.id);
  engineOption(model,custom,'Autre modèle…');
  model.value=current?(models.some(m=>m.id===current)?current:custom):'';manual.value=current;setEfforts(chat.record.effort||'');ready=true;state.modelSync();
}
async function renderChatResourcePanel(chat,kind){
  const panel=chat.r('panelContent'),token=chat.panelToken,environment=kind==='environment';
  const controls=chatNode('div','chat-file-toolbar'),choices=chatNode('div','resource-choices');
  controls.append(chatButton(environment?'Inventaire des environnements':'Gérer les connecteurs',()=>{openApp(environment?'environments':'connectors');}));
  if(chat.record.projectId)controls.append(chatButton('Ressources du projet',()=>wbProjectNav(chat.record.projectId,'Ressources')));
  panel.replaceChildren(controls);
  if(chat.record.projectResources)panel.append(chatNode('p','small-copy','Les ressources du projet sont héritées. Tu peux exclure une ressource ou définir un accès propre à cette conversation.'));
  if(environment){
    panel.append(chatNode('p','small-copy','Les environnements ont leur propre système de fichiers. Les autoriser permet à l’IA d’y travailler, sans changer son dossier de conversation.'));
    const create=chatNode('div','resource-create-actions');
    const scope=chatNode('select');
    resourceOption(scope,'conversation','Cette conversation');
    if(chat.record.projectId&&chat.record.inheritProjectResources!==false)resourceOption(scope,'project','Projet · '+chat.record.project);
    scope.value='conversation';
    create.append(scope,chatButton('+ Créer ou connecter',()=>{
      const target=scope.value==='project'?chat.record.projectId:null;
      beginEnvironmentCreation({origin:'workbench',context:target?'Nouvel environnement du projet '+chat.record.project:'Nouvel environnement pour '+chat.record.name,onCreated:async item=>{
        await attachCreatedResource(item,{conversationId:chat.id,projectId:target});
        await openChat(chat.id);await refreshChat(chat);if(chat.panel==='environments'){chat.panelToken++;renderChatEnvironments(chat);}
      }});
    },'button'));panel.append(create);
  }
  panel.append(choices);
  choices.append(chatNode('p','small-copy','Chargement…'));
  try{
    const catalog=await resourceApi();
    if(chat.panelToken!==token)return;
    const items=environment?catalog.environments:catalog.connectors;
    if(!Array.isArray(items))throw Error('Inventaire indisponible.');
    if(environment&&catalog.warning)throw Error(catalog.warning);
    const read=renderResourceChoices(choices,items,chat.record,kind);
    panel.append(chatSaveButton(chat,'Enregistrer les accès',read));
  }catch(e){if(chat.panelToken===token)choices.replaceChildren(chatNode('p','chat-error',e.message));}
}
const renderChatEnvironments=chat=>renderChatResourcePanel(chat,'environment');
const renderChatConnectors=chat=>renderChatResourcePanel(chat,'connector');
async function renderChatConfig(chat){
  const c=chat.record,panel=chat.r('panelContent'),token=chat.panelToken;panel.replaceChildren();
  const name=chatField(panel,'Nom',c.name),project=chatField(panel,'Projet','','select');
  try{
    const projects=await agentApi('/projects');if(chat.panelToken!==token)return;
    for(const [v,text] of [['','Sans projet'],...projects.filter(p=>!p.archived||p.id===c.projectId).map(p=>[p.id,p.name])]){const option=chatNode('option','',text);option.value=v;project.append(option);}project.value=c.projectId||'';
  }catch(e){if(chat.panelToken===token)panel.append(chatNode('p','chat-error',e.message));return;}
  const instructions=chatField(panel,'Instructions',c.instructions,'textarea'),memory=chatField(panel,'Mémoire persistante',c.memory,'textarea');
  panel.append(chatSaveButton(chat,'Enregistrer les réglages',()=>({name:name.value,projectId:project.value||null,instructions:instructions.value,memory:memory.value})),
    managerAction('Exporter la conversation',()=>chatExport(chat.record)),managerAction('Nouveau contexte · réglages et mémoire seulement',()=>makeBranch(chat,0)),managerAction('Résumer la conversation',()=>{chat.r('prompt').value='Résume notre conversation, les décisions, tâches en cours et informations utiles.';fitChatPrompt(chat);chat.r('prompt').focus();}),managerAction('Nouveau contexte (branche textuelle)',()=>makeBranch(chat,chat.record.messages.length)));
}
