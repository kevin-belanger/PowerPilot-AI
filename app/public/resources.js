// Shared presentation for project/conversation resources and the infrastructure inventory.
const resourceApi=(path='',body)=>agentApi('/resources'+path,body);
function resourceSummary(item){
  if(item.kind==='docker'||item.image)return [item.image,item.memory==null?'RAM inconnue':item.memory===0?'RAM illimitée':item.memory+' Mio',item.cpus==null?'CPU inconnu':item.cpus===0?'CPU illimité':item.cpus+' vCPU',item.state==='running'?'En marche':item.state==='exited'?'Arrêté':item.state].filter(Boolean).join(' · ');
  if(item.kind==='host')return 'Machine hôte'+(item.state==='unconfigured'?' · À configurer':'');
  if(item.kind==='ssh')return 'Serveur distant · SSH';
  return (connectorKinds[item.kind]||item.kind)+(item.readOnly?' · Lecture seule':'')+(item.connected===false?' · À connecter':'')+(item.global?' · Accès global':'');
}
function resourceLinks(item,{links=false}={}){
  const root=el('div','resource-links'),projects=item.projects||[],conversations=item.conversations||[];
  if(item.description)root.append(el('p','resource-description',item.description));
  if(!projects.length&&!conversations.length){root.append(el('small','small-copy','Aucune association'));return root;}
  const group=(title,rows,fn)=>{if(!rows.length)return;const list=el('div','resource-link-group');list.append(el('small','',title));
    for(const row of rows){const label=row.name+(row.inUse?' · Utilisation en cours':row.status==='running'?' · Conversation active':row.status==='queued'?' · En attente':'')+(row.inherited?' · Hérité':'');
      if(links){const b=commandButton(label,async()=>{try{await fn(row);}catch(e){chatError(e);}});b.className='resource-link';list.append(b);}
      else list.append(el('span','resource-tag',label));
    }root.append(list);};
  group('Projets',projects,p=>{wbProjectNav(p.id,'Ressources');if(active&&['environments','connectors'].includes(active))minimizeApp(active);});
  group('Conversations et agents',conversations,async c=>{await openChat(c.id);if(active&&['environments','connectors'].includes(active))minimizeApp(active);});
  return root;
}
async function editResourceDescription(item){
  const value=prompt('Utilité de « '+item.name+' » (1 000 caractères maximum)',item.description||'');
  if(value===null)return false;
  await resourceApi('/'+item.id+'/description',{description:value.trim()});return true;
}
function renderHostCapacity(root,id='local'){
  root.replaceChildren(el('span','small-copy','Lecture des ressources…'));
  return resourceApi('/host?id='+encodeURIComponent(id)).then(h=>{
    const format=v=>v==null?'—':(v>=1024?(v/1024).toLocaleString('fr-CA',{maximumFractionDigits:1})+' Gio':v+' Mio');
    root.replaceChildren();
    const line=el('div','resource-capacity-line');
    line.append(el('strong','',h.name||'Serveur'),el('span','small-copy',format(h.memoryAvailableMiB)+' disponibles / '+format(h.memoryTotalMiB)+' RAM · '+(h.cpus??'—')+' vCPU'));
    root.append(line);
    if(h.platform)root.append(el('small','small-copy',[h.platform,h.arch,h.processor].filter(Boolean).join(' · ')));
    if(h.swapTotalMiB!=null)root.append(el('small','small-copy','Swap : '+format(h.swapFreeMiB)+' libres / '+format(h.swapTotalMiB)));
    if(h.canCreateDocker===false&&h.platform)root.append(el('small','small-copy','Docker indisponible. Les services conteneurisés sont suspendus.'));
    if(h.dockerMemoryMiB!=null)root.append(el('small','small-copy','Moteur Docker : '+format(h.dockerMemoryMiB)+' RAM · '+(h.dockerCpus??'—')+' vCPU'));
    if(h.memoryTotalMiB>0&&h.memoryAvailableMiB!=null){const progress=el('progress','resource-meter');progress.max=h.memoryTotalMiB;progress.value=Math.min(h.memoryAvailableMiB,h.memoryTotalMiB);progress.setAttribute('aria-label','Mémoire vive disponible');root.append(progress);}
    root.append(el('small','small-copy','Charge 1 min : '+(h.load1==null?'—':h.load1.toFixed(2))+' · Disque : '+format(h.diskAvailableMiB)+' · '+(h.diskScope||'')));
    if(h.runningEnvironments!=null)root.append(el('small','small-copy',h.runningEnvironments+' environnement(s) actif(s) · '+h.stoppedEnvironments+' arrêté(s)'+(h.dockerContainersRunning!=null?' · '+h.dockerContainersRunning+' conteneurs Docker actifs (tous services)':'')+' · Limites actives : '+format(h.configuredMemoryMiB)+' RAM / '+h.configuredCpus+' vCPU'+(h.unlimitedMemory||h.unlimitedCpus?' · Limites illimitées : '+h.unlimitedMemory+' RAM / '+h.unlimitedCpus+' CPU':'')+(h.unknownLimits?' · '+h.unknownLimits+' limites inconnues':'')+'. Les limites ne sont pas des réservations.'));
  }).catch(e=>root.replaceChildren(el('small','small-copy','Capacités indisponibles : '+e.message)));
}
function resourceOption(select,value,label){const option=el('option','',label);option.value=value;select.append(option);}
// Return only direct grants and exclusions, never flatten inherited grants into a conversation.
function renderResourceChoices(root,items,record,kind,{project=false}={}){
  const env=kind==='environment',direct=env?record.environmentIds||[]:record.connectorGrants||[],inherited=project?[]:(env?record.projectResources?.environmentIds:record.projectResources?.connectorGrants)||[],excluded=project?[]:(env?record.excludedEnvironmentIds:record.excludedConnectorIds)||[];
  const has=(rows,id)=>env?rows.includes(id):rows.find(g=>g.id===id);
  const fields=[];
  const rows=items.filter(e=>e.state!=='unconfigured').sort((a,b)=>Number(!!(has(direct,b.id)||has(inherited,b.id)))-Number(!!(has(direct,a.id)||has(inherited,a.id)))||a.name.localeCompare(b.name));
  root.replaceChildren();
  if(!rows.length)root.append(el('p','small-copy','Aucune ressource configurée.'));
  for(const item of rows){
    const current=has(direct,item.id),fromProject=has(inherited,item.id),common=fromProject||(!env&&!project&&item.global?{id:item.id,mode:item.readOnly?'read':'write'}:null);
    const card=el('div','resource-choice'),label=el('label','resource-choice-label'),details=el('div','resource-choice-text');
    details.append(el('strong','',item.name),el('small','small-copy',resourceSummary(item)));
    const inheritedLabel=env?'Hérité du projet':(fromProject?'Hérité du projet':'Accès global')+' · '+(common?.mode==='write'&&!item.readOnly?'Lecture et écriture':'Lecture');
    let input;
    if(env&&!common){
      input=el('input');input.type='checkbox';input.checked=!!current;input.value=item.id;
    }else{
      input=el('select');
      resourceOption(input,'',!env&&project&&item.global?'Hériter de l’accès global':'Aucun accès');
      if(common)resourceOption(input,'inherit',inheritedLabel);
      if(env)resourceOption(input,'direct','Accès propre à la conversation');
      else {resourceOption(input,'read','Lecture seule');if(!item.readOnly)resourceOption(input,'write','Lecture et écriture');}
      input.value=current?(env?'direct':item.readOnly?'read':current.mode):common&&!excluded.includes(item.id)?'inherit':'';
    }
    input.setAttribute('aria-label',item.name);label.append(details,input);card.append(label);if(!item.global)card.append(resourceLinks(item));root.append(card);fields.push({item,input,common});
  }
  return ()=>{
    const allowed=[],blocked=[];
    for(const {item,input,common} of fields){
      const value=input.type==='checkbox'?(input.checked?'direct':''):input.value;
      if(value&&value!=='inherit')allowed.push(env?item.id:{id:item.id,mode:value});
      else if(!value&&common)blocked.push(item.id);
    }
    return env?{environmentIds:allowed,...(!project?{excludedEnvironmentIds:blocked}:{})}:{connectorGrants:allowed,...(!project?{excludedConnectorIds:blocked}:{})};
  };
}
async function attachCreatedResource(item,{conversationId,projectId}){
  if(projectId){
    const p=await agentApi('/projects/'+projectId);
    await agentApi('/projects/'+projectId+'/edit',{environmentIds:[...new Set([...(p.environmentIds||[]),item.id])]});
    await refreshWorkbench({render:false});
  }else if(conversationId){
    const c=await agentApi(chatPath(conversationId));
    await editChat(conversationId,{environmentIds:[...new Set([...(c.environmentIds||[]),item.id])],excludedEnvironmentIds:(c.excludedEnvironmentIds||[]).filter(id=>id!==item.id)});
  }
}
