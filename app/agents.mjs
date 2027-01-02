import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {createAgentRuntimes} from './agent-runtimes.mjs';
import {createCodexAccounts} from './codex-accounts.mjs';
import {createClaudeAccounts} from './claude-accounts.mjs';
import {bounded,configOf,conversationConfig,summarizeActivity,nativeActivity,usageFrom} from './agent-conversation.mjs';

import {contextDocuments,promptWithContext,historyPage} from './agent-context.mjs';
import {migrateWorkbench,newProject,linkProject,projectOf,editProject,projectView,taskRecord,taskOf,taskView,taskBlocked,isAgent,activeAgent,updateRunTask} from './agent-workbench.mjs';
import {effectiveResources,resourceAssociations,resourceInstruction,workspaceGuide,unique} from './agent-resources.mjs';
import {inspectLocalResources,inspectRemoteResources,checkCreationCapacity} from './host-resources.mjs';
import {options as environmentOptions,images} from './environments.mjs';
import {createApprovalQueue} from './connector-approvals.mjs';

const fail=(status,message)=>Object.assign(new Error(message),{status});
const name=(value,max=80)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw fail(400,'Nom invalide');return value.trim();};
const sessionId=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value);
const connectorTools=[
  {name:'list_connectors',description:'Liste uniquement les services connectés autorisés pour cette conversation PowerPilot.',inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'list_connector_tools',description:'Consulte le catalogue et les schémas des outils d’un connecteur autorisé. Pagination offset/limit, recherche facultative.',inputSchema:{type:'object',properties:{connectorId:{type:'string'},offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:50},query:{type:'string'}},required:['connectorId'],additionalProperties:false}},
  {name:'call_connector_tool',description:'Appelle un outil d’un connecteur autorisé. Utilise le nom exact et ses arguments obtenus avec list_connector_tools. Les approbations sont présentées à l’utilisateur dans PowerPilot.',inputSchema:{type:'object',properties:{connectorId:{type:'string'},tool:{type:'string'},arguments:{type:'object',additionalProperties:true}},required:['connectorId','tool','arguments'],additionalProperties:false}}
];
const tools=[
  {name:'read_conversation_history',description:'Lit les messages conservés de cette conversation PowerPilot, y compris ceux des anciens moteurs. Pagination par offset (0 par défaut), limite de 1 à 15. Pour lire intégralement un message abrégé, indique messageIndex et charOffset.',inputSchema:{type:'object',properties:{offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:15},messageIndex:{type:'integer',minimum:0},charOffset:{type:'integer',minimum:0}},additionalProperties:false}},
  {name:'list_environments',description:'Liste les environnements PowerPilot autorisés pour cette conversation.',inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'execute_command',description:'Exécute une commande shell dans un environnement PowerPilot autorisé. Utilise son identifiant exact, obtenu avec list_environments.',inputSchema:{type:'object',properties:{environmentId:{type:'string'},command:{type:'string'}},required:['environmentId','command'],additionalProperties:false}}
];
const scopeSchema={type:'string',enum:['conversation','project']};
const purposeSchema={type:'string',minLength:1,maxLength:1000};
const resourceTools=[
  {name:'get_work_context',description:'Identité de la conversation, projet, espaces de travail persistants, guide des ressources, accès effectifs et tâches du contexte.',inputSchema:{type:'object',properties:{}}},
  {name:'list_available_environments',description:'Découvre les environnements, même non autorisés, leurs usages, ressources, projets et conversations. Le catalogue ne donne aucun accès. '+resourceInstruction,inputSchema:{type:'object',properties:{}}},
  {name:'get_host_resources',description:'Capacités actuelles de la machine hôte et du moteur Docker facultatif (hostId local, par défaut) ou d’une connexion SSH autorisée. Les limites des conteneurs ne sont pas des réservations.',inputSchema:{type:'object',properties:{hostId:{type:'string'}}}},
  {name:'request_environment_access',description:'Demande une autorisation explicite pour un environnement existant adapté au travail. '+resourceInstruction,inputSchema:{type:'object',properties:{environmentId:{type:'string'},purpose:purposeSchema,scope:scopeSchema},required:['environmentId','purpose']}},
  {name:'request_environment_creation',description:'Demande un conteneur local après lecture de get_host_resources. La création et les accès nécessitent une approbation utilisateur. '+resourceInstruction,inputSchema:{type:'object',properties:{name:{type:'string'},image:{enum:images},memory:{enum:[256,512,1024,2048,4096,8192,16384],description:'Limite RAM en Mio'},cpus:{enum:[0.5,1,2,4,8]},purpose:purposeSchema,scope:scopeSchema,hostId:{type:'string',enum:['local']}},required:['name','image','memory','cpus','purpose']}}
];
const connectorResourceTools=[
  {name:'list_available_connectors',description:'Découvre les connecteurs et leurs associations sans révéler les secrets ni accorder un accès.',inputSchema:{type:'object',properties:{}}},
  {name:'request_connector_access',description:'Demande un accès à un connecteur existant avec approbation utilisateur. Préfère la lecture seule.',inputSchema:{type:'object',properties:{connectorId:{type:'string'},mode:{enum:['read','write']},purpose:purposeSchema,scope:scopeSchema},required:['connectorId','mode','purpose']}}
];
const workTools=[
  {name:'list_work_tasks',description:'Liste les tâches du projet ou celles déléguées depuis cette conversation indépendante, avec leurs exécutions.',inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'create_work_task',description:'Crée une tâche dans le contexte courant. Les dépendances doivent être des identifiants de tâches visibles.',inputSchema:{type:'object',properties:{title:{type:'string'},description:{type:'string'},deliverables:{type:'string'},priority:{enum:['low','normal','high','urgent']},dependencies:{type:'array',items:{type:'string'}}},required:['title'],additionalProperties:false}},
  {name:'update_work_task',description:'Met à jour le statut ou la description d’une tâche visible qui n’a pas d’agent actif.',inputSchema:{type:'object',properties:{taskId:{type:'string'},status:{enum:['todo','in_progress','done','failed','interrupted','cancelled']},description:{type:'string'}},required:['taskId'],additionalProperties:false}},
  {name:'list_engines',description:'Liste les moteurs configurés pour déléguer à un autre moteur. Le compte courant est utilisé par défaut.',inputSchema:{type:'object',properties:{},additionalProperties:false}},
  {name:'launch_task_agent',description:'Démarre ou met en file un agent autonome sur une tâche visible. Il hérite des accès de la conversation appelante. Retourne immédiatement ; consulte get_task_agent pour le résultat.',inputSchema:{type:'object',properties:{taskId:{type:'string'},accountId:{type:'string'}},required:['taskId'],additionalProperties:false}},
  {name:'get_task_agent',description:'Consulte l’état et le dernier compte rendu d’un agent attaché à une tâche visible. Ne bloque pas en attendant son résultat.',inputSchema:{type:'object',properties:{agentId:{type:'string'}},required:['agentId'],additionalProperties:false}},
  {name:'list_project_files',description:'Liste les fichiers dans le dossier commun du projet actuel.',inputSchema:{type:'object',properties:{path:{type:'string'}},additionalProperties:false}},
  {name:'read_project_file',description:'Lit un fichier texte du projet courant (extrait borné).',inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path'],additionalProperties:false}},
  {name:'write_project_file',description:'Crée un nouveau fichier texte dans le projet courant sans écraser un fichier existant.',inputSchema:{type:'object',properties:{path:{type:'string'},text:{type:'string'}},required:['path','text'],additionalProperties:false}}
];
export async function createAgents(dataDir,{docker,environments,ssh,version,sharedPath,hostDir,connectors,runtimeFactory=createAgentRuntimes,idleMs=900000,maxConcurrent=4}){
  const folder=resolve(dataDir,'agents'),file=resolve(folder,'state.json');
  await mkdir(folder,{recursive:true,mode:0o700});
  let state=await readFile(file,'utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return {accounts:[],conversations:[]};throw e;});
  let queue=Promise.resolve();
  const needsMigration=migrateWorkbench(state);
  state.resourceDescriptions??={};
  function mutate(fn){
    const job=queue.then(async()=>{
      const next=structuredClone(state),result=fn(next),tmp=file+'.tmp';
      await writeFile(tmp,JSON.stringify(next),{mode:0o600});await rename(tmp,file);state=next;return result;
    });queue=job.catch(()=>{});return job;
  }
  if(needsMigration)await mutate(()=>{});
  const account=id=>{const row=state.accounts.find(a=>a.id===id);if(!row)throw fail(404,'Compte IA introuvable');return row;};
  const conversation=id=>{const row=state.conversations.find(c=>c.id===id);if(!row)throw fail(404,'Conversation introuvable');return row;};
  const runtime=runtimeFactory(docker,{account,sharedPath,hostDir,idleMs,dataDir});
  const codex=createCodexAccounts(runtime,ssh,{version}),claude=createClaudeAccounts(runtime,ssh);
  const jobs=new Map(),tokens=new Map(),authChecks=new Map(),deleting=new Set(),removingConversations=new Set(),fileOps=new Map(),switching=new Map();
  function availableAccount(id){
    const row=account(id);
    if(deleting.has(id))throw fail(409,'Suppression du compte IA en cours.');
    return row;
  }
  // Les tâches en cours au moment d'une mise à jour ne sont pas relancées automatiquement.
  const interrupted=state.conversations.filter(c=>c.status==='running'||isAgent(c)&&c.status==='queued');
  if(interrupted.length)await mutate(s=>{for(const c of s.conversations)if(c.status==='running'||isAgent(c)&&c.status==='queued'){c.status='interrupted';c.error='Le serveur a redémarré. La session peut être reprise.';updateRunTask(s,c,'interrupted');}});
  // Annule un éventuel processus orphelin sans réveiller un compte arrêté.
  for(const c of interrupted.filter(c=>c.accountId&&c.status==='running'))await runtime.stopTurn?.(c.accountId,c.id).catch(e=>console.error('Reprise IA : '+e.message));
  const timer=setInterval(()=>runtime.sweep(state.accounts.filter(a=>!deleting.has(a.id)).map(a=>a.id)).catch(e=>console.error('Veille IA : '+e.message)),30000);timer.unref();
  async function allowedEnvironments(ids){
    const local=await environments.list().catch(()=>[]);
    return [...local,...ssh.listRemotes()].filter(e=>ids.includes(e.id)&&e.state!=='unconfigured');
  }
  const effective=c=>{const access=effectiveResources(state,c),grants=new Map((connectors?.defaults?.()||[]).filter(g=>!(c.excludedConnectorIds||[]).includes(g.id)).map(g=>[g.id,g]));for(const g of access.connectorGrants)grants.set(g.id,g);return {...access,connectorGrants:[...grants.values()]};};
  const catalogAssociations=(kind,id)=>resourceAssociations(state,kind,id,id=>jobs.has(id),(cid,rid)=>[...(jobs.get(cid)?.resourceActivity.values()||[])].includes(rid));
  const resourceMetadata=(kind,id)=>({description:state.resourceDescriptions?.[id]||'',...catalogAssociations(kind,id)});
  async function environmentCatalog({ui=false}={}){
    let local=[],warning='';
    try{local=await environments.list();}catch(e){warning='Docker : '+e.message;}
    const remote=ssh.listRemotes(),rows=[...remote.filter(e=>e.kind==='host'),...local,...remote.filter(e=>e.kind!=='host')];
    return {environments:rows.map(e=>({
      id:e.id,name:e.name,kind:e.kind||'docker',state:e.state,image:e.image,memory:e.memory??null,cpus:e.cpus??null,shared:!!e.shared,
      hostId:e.kind==='ssh'?e.id:'local',...resourceMetadata('environment',e.id),
      ...(ui?{host:e.host,port:e.port,username:e.username}: {})
    })),warning};
  }
  function connectorCatalog(){
    return (connectors?.list?.()||[]).map(c=>({id:c.id,name:c.name,kind:c.kind,readOnly:c.readOnly,connected:c.connected,services:c.kind==='google'?c.config?.services:undefined,global:!!c.global,...(c.service?{service:true,preferred:c.preferred,serviceCategory:c.serviceCategory}:{}),
      ...resourceMetadata('connector',c.id)}));
  }
  async function hostResources(hostId='local',caller=null){
    if(hostId==='local')return inspectLocalResources(docker,environments,dataDir);
    if(caller&&!effective(caller).environmentIds.includes(hostId))throw fail(403,'Cette connexion SSH n’est pas autorisée.');
    const remote=ssh.listRemotes().find(e=>e.id===hostId&&e.state!=='unconfigured');
    if(!remote)throw fail(404,'Serveur introuvable.');
    return inspectRemoteResources(ssh,remote);
  }
  const engineOf=c=>state.accounts.find(a=>a.id===c.accountId);
  const attribution=a=>({accountId:a.id,provider:a.provider,name:a.name});
  const projectContext=c=>c.projectId?state.projects.find(p=>p.id===c.projectId):null;
  const withProject=c=>({...c,projectContext:projectContext(c)});
  const view=c=>{const {seed,queuedPrompt,...publicConversation}=c;return {...publicConversation,...configOf(c),provider:engineOf(c)?.provider||null,accountName:engineOf(c)?.name||'Aucun moteur',
    status:jobs.has(c.id)?'running':switching.has(c.id)?'switching':c.status,environmentIds:c.environmentIds||[],connectorGrants:c.connectorGrants||[],excludedEnvironmentIds:c.excludedEnvironmentIds||[],excludedConnectorIds:c.excludedConnectorIds||[],effectiveResources:effective(c),projectResources:c.inheritProjectResources===false?null:projectContext(c)?{environmentIds:projectContext(c).environmentIds||[],connectorGrants:projectContext(c).connectorGrants||[]}:null,approvals:jobs.get(c.id)?.approvals.list()||[],partial:jobs.get(c.id)?.partial||'',
    activity:[...(c.activity||[]),...(jobs.get(c.id)?.activity||[])].slice(-150),currentActivity:jobs.get(c.id)?.activity.findLast(a=>a.state==='running')||null,usage:jobs.get(c.id)?.usage||c.usage||null,
    workspace:'/home/node/conversations/'+c.id};};
  const summary=c=>({id:c.id,name:c.name,accountId:c.accountId,status:jobs.has(c.id)?'running':switching.has(c.id)?'switching':c.status,updatedAt:c.updatedAt,project:c.project||'',projectId:c.projectId||null,kind:c.kind||'conversation',pinned:!!c.pinned,archived:!!c.archived,provider:engineOf(c)?.provider||null,accountName:engineOf(c)?.name||c.engineHistory?.at(-1)?.name||'Aucun moteur',messageCount:c.messages.length,assistantMessageCount:c.messages.filter(m=>m.role==='assistant').length,approvalCount:jobs.get(c.id)?.approvals.list().length||0});
  const usableConversation=id=>{const c=conversation(id);if(c.accountId)availableAccount(c.accountId);if(switching.has(id))throw fail(409,'Changement de moteur en cours.');if(removingConversations.has(id))throw fail(409,'Suppression de la conversation en cours.');return c;};
  async function validateEnvironments(value){
    if(value!==undefined&&!Array.isArray(value))throw fail(400,'Environnements invalides');
    const ids=unique(value);
    if(ids.length>100||ids.some(id=>typeof id!=='string'||!/^(?:[a-f0-9]{64}|ssh-[a-f0-9]{32})$/.test(id)))throw fail(400,'Environnements invalides');
    if(ids.length&&(await allowedEnvironments(ids)).length!==ids.length)throw fail(400,'Un environnement sélectionné n’existe plus.');
    return ids;
  }
  function exclusions(value){
    if(!Array.isArray(value)||value.length>100||value.some(id=>typeof id!=='string'||id.length>100))throw fail(400,'Exclusions invalides.');
    return unique(value);
  }
  async function projectResourceChanges(body){
    const changes={};
    if('environmentIds'in body)changes.environmentIds=await validateEnvironments(body.environmentIds);
    if('connectorGrants'in body)changes.connectorGrants=connectors?connectors.validate(body.connectorGrants):[];
    return changes;
  }
  function retireEngine(row,a,reason){
    if(!a)return;
    const engine=attribution(a);
    for(const m of row.messages)if(m.role==='assistant'&&!m.engine)m.engine=engine;
    row.engineHistory=[...(row.engineHistory||[]),{...engine,sessionId:row.sessionId||null,model:row.model||'',effort:row.effort||'',at:Date.now(),messageCount:row.messages.length,reason}];
    row.sessionId=null;row.model='';row.effort='';row.usage=null;row.error='';
  }
  const updateConversation=(id,fn)=>mutate(s=>fn(s.conversations.find(c=>c.id===id)));
  // Metadata requests and login checks share the same per-account RPC queue.
  // Quota polling must not race a conversation starting or a model catalogue read.
  async function accountOperation(id,fn){
    availableAccount(id);
    const prior=authChecks.get(id)||Promise.resolve();
    const check=prior.catch(()=>{}).then(()=>fn(availableAccount(id)));
    authChecks.set(id,check);
    try{return await check;}finally{if(authChecks.get(id)===check)authChecks.delete(id);}
  }
  async function authStatus(id,owner){
    return accountOperation(id,a=>a.provider==='codex'?codex.status(id,owner):claude.status(id));
  }
  async function run(c,prompt,job,owner){
    const a=account(c.accountId),token=randomBytes(32).toString('hex');
    let release=()=>{};
    tokens.set(token,{job,token,conversationId:c.id,owner,delegated:0});job.token=token;
    summarizeActivity(job,{label:'Préparation du moteur',state:'running',key:'prepare'},token);
    let nativeId=c.sessionId,answer='',stderr='',failure='',exitCode,contextReady=false;
    try{
      release=runtime.lease(a.id);
      const info=await authStatus(a.id,owner);
      if(job.cancelled)throw Error('Interrompu.');
      if(!info.connected||info.method!==(a.provider==='codex'?'chatgpt':'claude.ai'))throw Error('Connecte ce compte à un abonnement dans Moteurs IA.');
      const cwd='/home/node/conversations/'+c.id;
      // Persist a portable handoff before invoking a new or resumed CLI session.
      if(c.projectId&&runtime.workspace)await runtime.workspace(null,c.projectId,'list','');
      await runtime.writeContext(a.id,c.id,contextDocuments(withProject(c),cwd));contextReady=true;
      if(job.cancelled)throw Error('Interrompu.');
      let argv;
      if(a.provider==='codex'){
        argv=['codex','exec','--json','--skip-git-repo-check','--dangerously-bypass-approvals-and-sandbox',
          '-c','mcp_servers.powerpilot.command="node"','-c','mcp_servers.powerpilot.args=["/powerpilot/mcp-bridge.mjs"]','-c','mcp_servers.powerpilot.env_vars=["POWERPILOT_MCP_TOKEN","POWERPILOT_MCP_URL"]','-c','mcp_servers.powerpilot.tool_timeout_sec=600',
          ...(c.model?['--model',c.model]:[]),...(c.effort?['-c','model_reasoning_effort='+JSON.stringify(c.effort)]:[]),
          ...(nativeId?['resume',nativeId]:[]),'--',promptWithContext(withProject(c),prompt)];
      }else{
        const config=JSON.stringify({mcpServers:{powerpilot:{type:'stdio',command:'node',args:['/powerpilot/mcp-bridge.mjs'],env:{POWERPILOT_MCP_TOKEN:token}}}});
        argv=['claude','-p','--verbose','--output-format','stream-json','--include-partial-messages','--strict-mcp-config','--mcp-config',config,'--permission-mode','bypassPermissions',...(c.model?['--model',c.model]:[]),...(c.effort?['--effort',c.effort]:[]),...(nativeId?['--resume',nativeId]:[]),'--',promptWithContext(withProject(c),prompt)];
      }
      summarizeActivity(job,{label:'Moteur prêt',state:'completed',key:'prepare'},token);
      const transport=await runtime.startTurn(a.id,c.id,argv,token);job.transport=transport;
      if(job.cancelled)await transport.cancel();
      transport.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-1500);});
      const lines=createInterface({input:transport.stdout,crlfDelay:Infinity});
      let receivedResult=false;
      for await(const line of lines){
        let event;try{event=JSON.parse(line);}catch{continue;}
        for(const entry of nativeActivity(a.provider,event)){
          // Connector inputs and returned mail/files must not be copied to the activity journal.
          if(/(?:list_connectors|list_connector_tools|call_connector_tool|web_search|web_fetch|generate_image|edit_image|analyze_image)/.test(entry.label||'')){if(entry.key)job.privateActivity.add(entry.key);continue;}
          if(job.privateActivity.has(entry.key))continue;
          summarizeActivity(job,entry,token);
        }
        const usage=usageFrom(a.provider,event);if(usage)job.usage=usage;
        if(a.provider==='claude'&&event.type==='stream_event'&&event.event?.type==='content_block_delta'&&event.event.delta?.type==='text_delta'){
          job.partial=(job.partial+event.event.delta.text).replaceAll(token,'[masqué]').slice(0,200000);
        }
        const id=a.provider==='codex'?event.type==='thread.started'&&event.thread_id:event.session_id;
        if(sessionId(id)&&nativeId!==id){nativeId=id;await updateConversation(c.id,row=>{row.sessionId=id;});}
        if(a.provider==='codex'){
          if(['item.updated','item.completed'].includes(event.type)&&event.item?.type==='agent_message'&&typeof event.item.text==='string'){
            job.partial=event.item.text.replaceAll(token,'[masqué]').slice(0,200000);
            if(event.type==='item.completed')answer=job.partial;
          }
          if(event.type==='turn.completed')receivedResult=true;
          if(event.type==='turn.failed')failure=event.error?.message||'Le tour Codex a échoué.';
        }else{
          if(event.type==='assistant')job.partial=(event.message?.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('\n')||job.partial;
          job.partial=job.partial.replaceAll(token,'[masqué]');
          if(event.type==='result'){receivedResult=true;answer=event.result||job.partial;if(event.is_error)failure=answer||'Claude Code a échoué.';}
        }
      }
      exitCode=await transport.done;
      if(!job.cancelled&&(exitCode!==0||!receivedResult||failure))throw Error(failure||'Le moteur IA a quitté sans terminer (code '+exitCode+'). '+stderr);
    }catch(e){failure=e.message;}
    finally{
      tokens.delete(token);job.controller.abort();job.approvals.cancel();
      try{
        await mutate(s=>{const row=s.conversations.find(row=>row.id===c.id);
          row.status=job.cancelled?'interrupted':failure?'error':isAgent(row)?'completed':'sleeping';
          row.error=job.cancelled?'Tour interrompu.':failure.replaceAll(token,'[masqué]').slice(0,2000);
          if(answer||job.partial)row.messages.push({role:'assistant',text:(answer||job.partial).replaceAll(token,'[masqué]').slice(0,200000),at:Date.now(),engine:attribution(a)});
          row.activity=[...(row.activity||[]),...job.activity.map(a=>a.state==='running'?{...a,state:job.cancelled?'interrupted':failure?'error':'completed'}:a)].slice(-150);
          if(job.usage)row.usage=job.usage;
          row.updatedAt=Date.now();
          updateRunTask(s,row,job.cancelled?'interrupted':failure?'failed':'done');
        });
        if(contextReady)await runtime.writeContext(a.id,c.id,contextDocuments(withProject(conversation(c.id)),'/home/node/conversations/'+c.id)).catch(e=>console.warn('Contexte portable : '+e.message));
      }finally{jobs.delete(c.id);release();scheduleDrain();}
    }
  }
  // Autonomous jobs reuse the existing CLI runtime and transcript, but have distinct
  // task/run identities and are not part of the interactive conversation list.
  let draining=false,closed=false;
  const owners=new Map();
  function scheduleDrain(){
    if(closed||draining)return;
    draining=true;
    queueMicrotask(async()=>{
      try{
        while(!closed&&jobs.size<maxConcurrent){
          const pending=state.conversations.filter(c=>isAgent(c)&&c.status==='queued'&&!taskBlocked(state,taskOf(state,c.taskId))).sort((a,b)=>['low','normal','high','urgent'].indexOf(taskOf(state,b.taskId).priority)-['low','normal','high','urgent'].indexOf(taskOf(state,a.taskId).priority)||a.createdAt-b.createdAt)[0];
          if(!pending)break;
          const owner=owners.get(pending.id);owners.delete(pending.id);
          try{await startTurn(pending.id,pending.queuedPrompt,owner,true);}
          catch(e){
            if(jobs.size>=maxConcurrent){owners.set(pending.id,owner);break;}
            await mutate(s=>{const c=s.conversations.find(c=>c.id===pending.id);if(c?.status==='queued'){c.status='error';c.error=e.message;updateRunTask(s,c,'failed');}});
          }
        }
      }catch(e){console.error('File des agents : '+e.message);}
      finally{draining=false;}
    });
  }
  async function startTurn(id,prompt,owner,autonomous=false){
    const c=usableConversation(id);
    if(isAgent(c)&&(!autonomous||c.status!=='queued'))throw fail(409,'Utilise les commandes de gestion de cet agent.');
    if(!c.accountId)throw fail(409,'Choisis un moteur IA pour poursuivre cette conversation.');
    if(c.archived)throw fail(409,'Restaure la conversation archivée avant d’envoyer un message.');
    if(fileOps.get(id))throw fail(409,'Attends la fin des opérations de fichiers.');
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>30000)throw fail(400,'Message invalide (maximum 30 000 caractères).');
    if(jobs.has(id)||jobs.size>=maxConcurrent)throw fail(409,'Limite de '+maxConcurrent+' tâches simultanées atteinte ou conversation déjà active.');
    const job={accountId:c.accountId,partial:'',cancelled:false,activity:[],usage:null,controller:new AbortController(),approvals:createApprovalQueue(),privateActivity:new Set(),resourceActivity:new Map()};
    jobs.set(id,job);
    try{await mutate(s=>{const row=s.conversations.find(x=>x.id===id);
      if(autonomous&&row.status!=='queued')throw fail(409,'Agent annulé.');
      row.status='running';row.error='';row.messages.push({role:'user',text:prompt,at:Date.now()});row.updatedAt=Date.now();
      if(row.autoTitle){row.name=prompt.trim().replace(/\s+/g,' ').slice(0,65);row.autoTitle=false;}row.draft='';
      delete row.queuedPrompt;updateRunTask(s,row,'running');
    });}catch(e){jobs.delete(id);throw e;}
    run(c,prompt,job,owner).catch(e=>console.error('Conversation IA : '+e.message));return {accepted:true};
  }
  const agentPrompt=(t,note='')=>('Exécute cette tâche de manière autonome. Vérifie le résultat, enregistre les livrables dans l’espace de travail le plus adapté et indique leur emplacement pour faciliter la reprise ou le partage avec le projet. Termine par un compte rendu factuel, les tests ou vérifications et les limites. Si tu délègues, consulte l’état des agents et ne déclare pas leurs tâches terminées sans résultat.\n\nObjectif : '+t.title+'\n'+t.description+'\nLivrables : '+t.deliverables+(note?'\n\nConsigne de reprise : '+note:'')).slice(0,30000);
  function scopedTasks(c){return state.tasks.filter(t=>c.projectId?t.projectId===c.projectId:!t.projectId&&(t.sourceConversationId===c.id||t.id===c.taskId));}
  const api={
    resourceMetadata,
    async resources(){return {...await environmentCatalog({ui:true}),connectors:connectorCatalog()};},
    hostResources,
    async describeResource(id,body){
      const all=await environmentCatalog();
      if(!all.environments.some(e=>e.id===id)&&!connectorCatalog().some(c=>c.id===id))throw fail(404,'Ressource introuvable.');
      const description=bounded(body.description??'',1000,'Description').trim();
      return mutate(s=>{s.resourceDescriptions??={};if(description)s.resourceDescriptions[id]=description;else delete s.resourceDescriptions[id];return {id,description};});
    },
    async forgetResource(kind,id){
      return mutate(s=>{delete s.resourceDescriptions?.[id];for(const row of [...s.projects,...s.conversations]){
        if(kind==='environment'){row.environmentIds=(row.environmentIds||[]).filter(x=>x!==id);if(row.excludedEnvironmentIds)row.excludedEnvironmentIds=row.excludedEnvironmentIds.filter(x=>x!==id);}
        else {row.connectorGrants=(row.connectorGrants||[]).filter(g=>g.id!==id);if(row.excludedConnectorIds)row.excludedConnectorIds=row.excludedConnectorIds.filter(x=>x!==id);}
      }});
    },
    listProjects(){return state.projects.map(p=>projectView(state,p));},
    getProject(id){return projectView(state,projectOf(state,id));},
    async createProject(body){const p=Object.assign(newProject(body),await projectResourceChanges(body));return mutate(s=>{s.projects.push(p);return projectView(s,p);});},
    async editProject(id,body){const changes=await projectResourceChanges(body);return mutate(s=>projectView(s,Object.assign(editProject(s,id,body),changes)));},
    async projectFiles(id,action,path='',input){
      projectOf(state,id);
      if(!['list','read','put','mkdir','rename','remove-entry'].includes(action))throw fail(400,'Action fichier invalide.');
      return runtime.workspace(null,id,action,path,input);
    },
    listTasks(){return state.tasks.map(t=>taskView(state,t));},
    async createTask(body,source=null){
      return mutate(s=>{
        const origin=source||body.sourceConversationId;
        const c=origin?s.conversations.find(x=>x.id===origin):null;
        if(origin&&!c)throw fail(404,'Conversation source introuvable.');
        const t=taskRecord(s,c?{...body,projectId:c.projectId||null}:body);if(c)t.sourceConversationId=c.id;
        s.tasks.push(t);return taskView(s,t);
      });
    },
    async editTask(id,body){
      const result=await mutate(s=>{
        const t=taskOf(s,id);
        if(s.conversations.some(c=>c.taskId===id&&activeAgent(c)))throw fail(409,'Interromps l’agent avant de modifier sa tâche.');
        const next=taskRecord(s,body,t);
        if(next.projectId!==t.projectId&&s.conversations.some(c=>c.taskId===id))throw fail(409,'Cette tâche a déjà un historique d’exécution.');
        Object.assign(t,next);return taskView(s,t);
      });scheduleDrain();return result;
    },
    async removeTask(id){
      return mutate(s=>{taskOf(s,id);if(s.tasks.some(t=>t.dependencies.includes(id))||s.conversations.some(c=>c.taskId===id))throw fail(409,'Cette tâche a des dépendants ou un historique. Annule-la plutôt.');s.tasks=s.tasks.filter(t=>t.id!==id);return {ok:true};});
    },
    listRuns(){return state.conversations.filter(isAgent).map(c=>({...summary(c),taskId:c.taskId,parentConversationId:c.parentConversationId||null,createdAt:c.createdAt,depth:c.depth||0}));},
    async launchAgent(body,owner,parent=null){
      const t=taskOf(state,body.taskId),source=parent||(body.inheritFrom?conversation(body.inheritFrom):null),accountId=body.accountId||source?.accountId;
      availableAccount(accountId);
      if(source&&!(scopedTasks(source).some(x=>x.id===t.id)))throw fail(403,'Cette tâche n’est pas accessible.');
      const depth=source?(source.depth||0)+1:0;
      if(depth>3)throw fail(409,'Profondeur de délégation maximale atteinte.');
      const ids=source?effective(source).environmentIds:await validateEnvironments(body.environmentIds);
      const grants=source?effectiveResources(state,source).connectorGrants:connectors?connectors.validate(body.connectorGrants):[];
      const c={id:randomUUID(),kind:'agent',taskId:t.id,projectId:t.projectId,project:t.projectName||state.projects.find(p=>p.id===t.projectId)?.name||'',parentConversationId:source?.id||null,depth,accountId,name:t.title.slice(0,80),instructions:source?.instructions||bounded(body.instructions??'',20000,'Instructions'),environmentIds:ids,connectorGrants:grants,excludedConnectorIds:source?.excludedConnectorIds||[],inheritProjectResources:!source,sessionId:null,messages:[],status:'queued',error:'',createdAt:Date.now(),updatedAt:Date.now(),...conversationConfig({project:t.projectName||state.projects.find(p=>p.id===t.projectId)?.name||'',model:body.model||'',effort:body.effort||''}),activity:[],queuedPrompt:agentPrompt(t)};
      await mutate(s=>{
        availableAccount(accountId);const current=taskOf(s,t.id);
        if(current.status==='done'||current.status==='cancelled')throw fail(409,'Rouvre cette tâche avant de lancer un agent.');
        if(current.projectId!==c.projectId||current.updatedAt!==t.updatedAt)throw fail(409,'La tâche a changé. Réessaie.');
        if(s.conversations.some(x=>x.taskId===t.id&&activeAgent(x)))throw fail(409,'Un agent exécute déjà cette tâche.');
        if(s.conversations.filter(activeAgent).length>=30)throw fail(409,'File d’agents pleine.');
        s.conversations.push(c);updateRunTask(s,c,'queued');
      });
      owners.set(c.id,owner);scheduleDrain();return view(c);
    },
    async resumeAgent(id,body,owner){
      const c=conversation(id);if(!isAgent(c)||!['interrupted','error','cancelled'].includes(c.status))throw fail(409,'Cet agent ne peut pas être repris.');
      availableAccount(c.accountId);
      const note=bounded(body.note??'',8000,'Consigne');
      await mutate(s=>{const row=s.conversations.find(x=>x.id===id),t=taskOf(s,row.taskId);
        if(!['interrupted','error','cancelled'].includes(row.status)||s.conversations.some(x=>x.taskId===t.id&&activeAgent(x)))throw fail(409,'Une exécution est déjà active.');
        if(t.status==='done'||t.status==='cancelled'&&row.status!=='cancelled')throw fail(409,'Rouvre cette tâche avant de reprendre un agent.');
        if(s.conversations.filter(activeAgent).length>=30)throw fail(409,'File d’agents pleine.');
        row.queuedPrompt=agentPrompt(t,note||'Reprends le travail en tenant compte du contexte et des fichiers existants.');row.status='queued';row.error='';row.updatedAt=Date.now();updateRunTask(s,row,'queued');
      });owners.set(id,owner);scheduleDrain();return {ok:true};
    },
    async listAccounts(){
      return Promise.all(state.accounts.map(async a=>({
        ...a,conversationCount:state.conversations.filter(c=>c.accountId===a.id&&!isAgent(c)).length,agentCount:state.conversations.filter(c=>c.accountId===a.id&&isAgent(c)).length,
        ...(deleting.has(a.id)?{state:'deleting'}:await runtime.status(a.id).catch(e=>({state:'error',error:e.message})))
      })));
    },
    async createAccount(body){
      if(!['codex','claude'].includes(body.provider))throw fail(400,'Fournisseur invalide');
      const a={id:randomBytes(32).toString('hex'),name:name(body.name),provider:body.provider,createdAt:Date.now()};
      await mutate(s=>s.accounts.push(a));runtime.ensure(a.id).catch(()=>{});return a;
    },
    async removeAccount(id){
      const a=availableAccount(id);
      if([...switching.values()].some(t=>t.from===id||t.to===id))throw fail(409,'Changement de moteur en cours.');
      if(state.conversations.some(c=>c.accountId===id&&c.status==='queued')||[...jobs.values()].some(j=>j.accountId===id)||state.conversations.some(c=>c.accountId===id&&(removingConversations.has(c.id)||fileOps.get(c.id))))throw fail(409,'Interromps les opérations de ce compte avant de le supprimer.');
      if(authChecks.has(id))throw fail(409,'Attends la fin de la vérification du compte.');
      deleting.add(id);
      try{
        await runtime.remove(id);
        return await mutate(s=>{
          const attached=s.conversations.filter(c=>c.accountId===id);
          for(const c of attached){const {error,usage}=c;retireEngine(c,a,'account-removed');c.accountId=null;if(isAgent(c)){c.error=error;c.usage=usage;}else c.status='unassigned';c.updatedAt=Date.now();}
          s.accounts=s.accounts.filter(a=>a.id!==id);
          return {ok:true,preservedConversations:attached.filter(c=>!isAgent(c)).length,deletedConversations:0,...(attached.some(isAgent)?{preservedAgents:attached.filter(isAgent).length}:{})};
        });
      }finally{deleting.delete(id);}
    },
    prepare(id){availableAccount(id);runtime.ensure(id).catch(()=>{});return {ok:true};},
    status:authStatus,
    async login(id,owner){return accountOperation(id,a=>{if(a.provider!=='codex')throw fail(400,'Utilise le terminal Claude.');return codex.begin(id,owner);});},
    poll:(id,owner)=>codex.poll(id,owner),cancelLogin:(id,owner)=>codex.cancel(id,owner),
    async logout(id){return accountOperation(id,a=>{if(state.conversations.some(c=>c.accountId===id&&c.status==='queued')||[...jobs.values()].some(j=>j.accountId===id))throw fail(409,'Interromps les conversations avant de déconnecter ce compte.');return (a.provider==='codex'?codex:claude).logout(id);});},
    terminal(id){availableAccount(id);return runtime.terminal(id);},
    listConversations(search=''){const q=String(search).slice(0,160).toLowerCase().trim();return state.conversations.filter(c=>!isAgent(c)&&(!q||[c.name,c.project,c.instructions,...c.messages.map(m=>m.text)].some(t=>String(t||'').toLowerCase().includes(q)))).map(summary);},
    getConversation:id=>view(conversation(id)),
    async createConversation(body){
      availableAccount(body.accountId);
      const ids=await validateEnvironments(body.environmentIds);
      const connectorGrants=connectors?connectors.validate(body.connectorGrants):[];
      const instructions=body.instructions||'';
      if(typeof instructions!=='string'||instructions.length>20000)throw fail(400,'Instructions trop longues');
      const c={id:randomUUID(),accountId:body.accountId,name:name(typeof body.name==='string'&&!body.name.trim()?'Nouvelle conversation':body.name||'Nouvelle conversation'),instructions,environmentIds:ids,connectorGrants,sessionId:null,messages:[],status:'sleeping',error:'',updatedAt:Date.now(),...conversationConfig({...body,autoTitle:typeof body.name!=='string'||!body.name.trim()}),activity:[]};
      await mutate(s=>{
        availableAccount(c.accountId);
        Object.assign(c,linkProject(s,body));s.conversations.push(c);
      });return view(c);
    },
    async editConversation(id,body){
      const c=usableConversation(id);
      const changes={};
      const projectChange=Object.hasOwn(body,'projectId')||Object.hasOwn(body,'project');
      if(isAgent(c)&&('archived'in body||'pinned'in body))throw fail(409,'Les exécutions sont conservées dans l’historique des tâches.');
      if(projectChange&&(jobs.has(id)||isAgent(c)))throw fail(409,'Le projet ne peut pas être modifié pendant cette exécution.');
      for(const key of ['name','pinned','archived','draft','memory','model','effort','instructions','environmentIds','connectorGrants','excludedEnvironmentIds','excludedConnectorIds']){
        if(!Object.hasOwn(body,key))continue;
        if(['memory','model','effort','instructions'].includes(key)&&(jobs.has(id)||c.status==='queued'))throw fail(409,'Attends la fin de la tâche pour modifier la configuration.');
        if(key==='name'){changes.name=name(body.name);changes.autoTitle=false;}
        else if(key==='instructions')changes.instructions=bounded(body.instructions,20000,'Instructions');
        else if(key==='environmentIds')changes.environmentIds=await validateEnvironments(body.environmentIds);
        else if(key==='connectorGrants')changes.connectorGrants=connectors?connectors.validate(body.connectorGrants):[];
        else if(['excludedEnvironmentIds','excludedConnectorIds'].includes(key))changes[key]=exclusions(body[key]);
        else changes[key]=conversationConfig({...configOf(c),[key]:body[key]})[key];
      }
      return mutate(s=>{const row=s.conversations.find(c=>c.id===id);usableConversation(id);if(projectChange){if(jobs.has(id))throw fail(409,'Conversation active.');const link=linkProject(s,body,row.projectId);if(link.projectId!==row.projectId)Object.assign(changes,{excludedEnvironmentIds:[],excludedConnectorIds:(row.excludedConnectorIds||[]).filter(id=>(connectors?.defaults?.()||[]).some(g=>g.id===id))});Object.assign(changes,link);}if(jobs.has(id)&&['memory','model','effort','instructions'].some(k=>Object.hasOwn(changes,k)))throw fail(409,'Conversation active.');Object.assign(row,changes);return view(row);});
    },
    async switchEngine(id,body){
      const c=usableConversation(id),target=availableAccount(body.accountId);
      if(c.accountId===target.id)return view(c);
      if(c.status==='queued'||jobs.has(id)||fileOps.get(id))throw fail(409,'Termine ou interromps la tâche et les opérations de fichiers avant de changer de moteur.');
      switching.set(id,{from:c.accountId,to:target.id});
      try{
        // Migrate the outgoing workspace before changing ownership. No authentication
        // or model call is needed, even if its subscription no longer works.
        if(c.accountId)await runtime.migrate(c.accountId);
        await updateConversation(id,row=>{
          const a=engineOf(row);availableAccount(target.id);
          retireEngine(row,a,'engine-changed');
          row.accountId=target.id;if(!isAgent(row))row.status='sleeping';row.updatedAt=Date.now();
        });
      }finally{switching.delete(id);}
      return view(conversation(id));
    },
    async removeConversation(id){
      const c=usableConversation(id);if(isAgent(c))throw fail(409,'L’historique d’un agent est conservé avec sa tâche.');if(jobs.has(id)||fileOps.get(id))throw fail(409,'Interromps d’abord cette conversation et attends la fin des opérations de fichiers.');
      removingConversations.add(id);
      try{if(runtime.workspace)await runtime.workspace(c.accountId,id,'remove');await mutate(s=>{s.conversations=s.conversations.filter(c=>c.id!==id);});return {ok:true};}
      finally{removingConversations.delete(id);}
    },
    async branchConversation(id,body){
      const c=usableConversation(id);
      const end=body.index??c.messages.length;
      if(!Number.isInteger(end)||end<0||end>c.messages.length)throw fail(400,'Position invalide.');
      const messages=structuredClone(c.messages.slice(0,end));
      const seed=messages.map(m=>m.role+': '+m.text).join('\n\n').slice(-60000);
      const branch={...c,...configOf(c),kind:'conversation',taskId:null,parentConversationId:null,depth:0,id:randomUUID(),name:name(body.name||('Branche · '+c.name).slice(0,80)),sessionId:null,messages,seed,activity:[],usage:null,pinned:false,archived:false,draft:'',autoTitle:false,engineHistory:[],status:c.accountId?'sleeping':'unassigned',error:'',updatedAt:Date.now()};
      await mutate(s=>{usableConversation(id);s.conversations.push(branch);});return view(branch);
    },
    async workspace(id,action,path='',input){
      const c=usableConversation(id);
      if((jobs.has(id)||c.status==='queued')&&['upload','shared'].includes(action))throw fail(409,'Attends la fin du tour pour joindre un fichier.');
      fileOps.set(id,(fileOps.get(id)||0)+1);
      try{return await runtime.workspace(c.accountId,id,action,path,input);}
      finally{const count=(fileOps.get(id)||1)-1;if(count)fileOps.set(id,count);else fileOps.delete(id);}
    },
    async models(id){return accountOperation(id,a=>{if(a.provider!=='codex')throw fail(422,'Catalogue direct indisponible pour ce fournisseur.');return codex.models(id);});},
    async quota(id){return accountOperation(id,a=>{if(a.provider!=='codex')throw fail(422,'Quota direct indisponible pour ce fournisseur.');return codex.quota(id);});},
    send:(id,body,owner)=>startTurn(id,body.text,owner),
    async stop(id){
      const c=conversation(id);const job=jobs.get(id);
      if(c.status==='queued'&&!job){owners.delete(id);await mutate(s=>{const row=s.conversations.find(x=>x.id===id);if(row.status==='queued'){row.status='cancelled';row.updatedAt=Date.now();delete row.queuedPrompt;updateRunTask(s,row,'cancelled');}});scheduleDrain();}
      if(job){job.cancelled=true;job.controller.abort();job.approvals.cancel();if(job.token)tokens.delete(job.token);await job.transport?.cancel();}
      return {ok:true};
    },
    answerApproval(id,body){conversation(id);const job=jobs.get(id);if(!job)throw fail(404,'Aucune tâche active.');return job.approvals.answer(body.id,body);},
    async mcp(authorization,message){
      const token=authorization?.startsWith('Bearer ')?authorization.slice(7):'';
      const permission=tokens.get(token);
      if(!permission)throw fail(403,'Accès MCP refusé');
      const {id,method,params}=message||{};
      const result=value=>({jsonrpc:'2.0',id,result:value});
      const error=(code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
      if(method==='initialize')return result({protocolVersion:params?.protocolVersion||'2024-11-05',capabilities:{tools:{}},instructions:workspaceGuide+'\n\n'+resourceInstruction,serverInfo:{name:'powerpilot',version}});
      if(id===undefined)return null;
      if(method==='ping')return result({});
      if(method==='tools/list')return result({tools:[...tools,...resourceTools,...(connectors?[...connectorTools,...connectorResourceTools,...(connectors.serviceTools?.(effective(conversation(permission.conversationId)).connectorGrants)||[])]:[]),...workTools.filter(t=>!t.name.includes('project_file')||conversation(permission.conversationId).projectId)]});
      if(method!=='tools/call')return error(-32601,'Méthode inconnue');
      const content=(text,isError=false)=>result({content:[{type:'text',text}],isError});
      try{
        const caller=conversation(permission.conversationId),args=params.arguments||{},visible=scopedTasks(caller);
        const access=()=>effective(conversation(permission.conversationId));
        const json=value=>content(JSON.stringify(value));
        const assertActive=()=>{if(tokens.get(token)!==permission||permission.job.controller.signal.aborted)throw Error('Tour interrompu.');};
        const toolName=params?.name;
        if(toolName==='get_work_context'){
          const p=projectContext(caller);
          return json({conversation:{id:caller.id,name:caller.name,kind:caller.kind||'conversation',instructions:caller.instructions||'',workspace:'/home/node/conversations/'+caller.id},project:p?{id:p.id,name:p.name,description:p.description,instructions:p.instructions,workspace:'/conversations/'+p.id}:null,
            workspaceGuide,sharedWorkspace:sharedPath?'/shared':null,...access(),environments:(await environmentCatalog()).environments.filter(e=>access().environmentIds.includes(e.id)),connectors:connectors?.available(access().connectorGrants)||[],tasks:visible.map(t=>taskView(state,t))});
        }
        if(toolName==='list_available_environments'){const catalog=await environmentCatalog();return json({...catalog,environments:catalog.environments.map(e=>({...e,authorized:access().environmentIds.includes(e.id)}))});}
        if(toolName==='get_host_resources')return json(await hostResources(args.hostId??'local',caller));
        if(toolName==='list_available_connectors'&&connectors){const grants=connectors.available(access().connectorGrants);return json(connectorCatalog().map(c=>({...c,access:grants.find(g=>g.id===c.id)?.access||null})));}
        if(['request_environment_access','request_environment_creation','request_connector_access'].includes(toolName)){
          const creation=toolName==='request_environment_creation',connector=toolName==='request_connector_access',scope=args.scope??'conversation';
          const purpose=bounded(args.purpose,1000,'Justification').trim();
          if(!purpose)throw Error('Justification requise.');
          if(!['conversation','project'].includes(scope)||scope==='project'&&(!caller.projectId||projectContext(caller)?.archived))throw Error('Portée de la demande invalide.');
          const project=projectContext(caller);
          const targetId=connector?args.connectorId:args.environmentId;
          let item,host,config;
          if(creation){
            if(args.hostId&&args.hostId!=='local')throw Error('La création Docker distante n’est pas disponible.');
            if(!Object.hasOwn(args,'memory')||!Object.hasOwn(args,'cpus'))throw Error('Précise les limites mémoire et CPU.');
            config=environmentOptions(args);host=await hostResources();checkCreationCapacity(config,host);
          }else{
            item=connector?connectorCatalog().find(c=>c.id===targetId):(await environmentCatalog()).environments.find(e=>e.id===targetId&&e.state!=='unconfigured');
            if(!item)throw Error('Ressource introuvable.');
            if(connector){if(!['read','write'].includes(args.mode)||item.readOnly&&args.mode==='write')throw Error('Mode d’accès invalide.');connectors.validate([{id:targetId,mode:args.mode}]);}
          }
          assertActive();
          const scopes=project&&!project.archived?['conversation','project']:['conversation'];
          const schema={type:'object',properties:{scope:{type:'string',title:'Association',enum:scopes,enumNames:scopes.map(x=>x==='project'?'Projet · '+project.name:'Conversation · '+caller.name),default:scope}},required:['scope']};
          if(creation)Object.assign(schema.properties,{
            memory:{type:'integer',enum:[256,512,1024,2048,4096,8192,16384].filter(n=>host.memoryTotalMiB==null||n<=host.memoryTotalMiB),title:'Limite mémoire (Mio)',default:config.memory},
            cpus:{type:'number',enum:[0.5,1,2,4,8].filter(n=>host.cpus==null||n<=host.cpus),title:'Limite processeurs (vCPU)',default:config.cpus}
          });
          if(creation)schema.required.push('memory','cpus');
          if(connector){schema.properties.mode={type:'string',enum:args.mode==='write'?['read','write']:['read'],enumNames:args.mode==='write'?['Lecture seule','Lecture et écriture']:['Lecture seule'],title:'Accès',default:args.mode};schema.required.push('mode');}
          const associations=item?[item.description,...item.projects.map(p=>'Projet : '+p.name),...item.conversations.map(c=>'Conversation : '+c.name+' ('+(c.inUse?'utilisation en cours':c.status)+')')].filter(Boolean).join('\n').slice(0,4000):'';
          const capacity=host?'\nServeur PowerPilot : '+(host.memoryAvailableMiB??'?')+' Mio disponibles / '+(host.memoryTotalMiB??'?')+' Mio, '+(host.cpus??'?')+' vCPU. Limites des conteneurs actifs : '+host.configuredMemoryMiB+' Mio / '+host.configuredCpus+' vCPU.'+(host.unlimitedMemory||host.unlimitedCpus?' Conteneurs sans limite : '+host.unlimitedMemory+' RAM / '+host.unlimitedCpus+' CPU.':'')+(host.memoryAvailableMiB!=null&&config.memory>host.memoryAvailableMiB?' Attention : la limite demandée dépasse la RAM actuellement disponible.':''):'';
          const decision=await permission.job.approvals.request({message:(creation?'Créer '+config.name+' ('+config.image+')':(connector?'Connecteur : ':'Environnement : ')+item.name)+'\nMotif : '+purpose+'\n'+associations+capacity,schema},permission.job.controller.signal);
          if(decision.action!=='accept')return json({approved:false,action:decision.action});
          assertActive();
          const chosen=decision.content.scope;
          if(chosen==='project'&&(!project||projectOf(state,project.id).archived))throw Error('Projet indisponible.');
          if(creation){
            config=environmentOptions({...config,memory:decision.content.memory,cpus:decision.content.cpus});checkCreationCapacity(config,await hostResources());assertActive();
            item=await environments.create(config);
          }else if(connector)connectors.validate([{id:targetId,mode:decision.content.mode}]);
          else if(!(await allowedEnvironments([targetId])).length)throw Error('Environnement indisponible.');
          if(creation&&(tokens.get(token)!==permission||permission.job.controller.signal.aborted)){await mutate(s=>{s.resourceDescriptions[item.id]=purpose;});throw Error('Tour interrompu : environnement créé sans association.');}
          assertActive();
          await mutate(s=>{
            assertActive();const row=s.conversations.find(c=>c.id===caller.id),p=chosen==='project'?projectOf(s,project.id):null;
            if(p?.archived)throw Error('Projet archivé.');
            if(creation){s.resourceDescriptions??={};s.resourceDescriptions[item.id]=purpose;}
            const grant=target=>{
              if(connector){target.connectorGrants=[...(target.connectorGrants||[]).filter(g=>g.id!==item.id),{id:item.id,mode:decision.content.mode}];target.excludedConnectorIds=(target.excludedConnectorIds||[]).filter(id=>id!==item.id);}
              else {target.environmentIds=unique([...(target.environmentIds||[]),item.id]);target.excludedEnvironmentIds=(target.excludedEnvironmentIds||[]).filter(id=>id!==item.id);}
            };
            if(p){grant(p);p.updatedAt=Date.now();}
            if(!p||row.inheritProjectResources===false)grant(row);
            else if(connector){row.connectorGrants=(row.connectorGrants||[]).filter(g=>g.id!==item.id);row.excludedConnectorIds=(row.excludedConnectorIds||[]).filter(id=>id!==item.id);}
            else {row.environmentIds=(row.environmentIds||[]).filter(id=>id!==item.id);row.excludedEnvironmentIds=(row.excludedEnvironmentIds||[]).filter(id=>id!==item.id);}
          });
          return json({approved:true,id:item.id,name:item.name,scope:chosen,access:connector?decision.content.mode:'shell',state:item.state});
        }
        const visibleTask=id=>{const t=visible.find(t=>t.id===id);if(!t)throw fail(403,'Tâche hors du contexte autorisé.');return t;};
        if(params?.name==='list_work_tasks')return content(JSON.stringify(visible.map(t=>taskView(state,t))));
        if(params?.name==='create_work_task'){
          if(permission.delegated>=12)throw Error('Limite de délégation pour ce tour atteinte.');
          for(const dep of args.dependencies||[])visibleTask(dep);
          permission.delegated++;
          return content(JSON.stringify(await api.createTask({title:args.title,description:args.description,deliverables:args.deliverables,priority:args.priority,dependencies:args.dependencies,projectId:caller.projectId||null},caller.id)));
        }
        if(params?.name==='update_work_task'){visibleTask(args.taskId);const changes={};for(const k of ['status','description'])if(Object.hasOwn(args,k))changes[k]=args[k];return content(JSON.stringify(await api.editTask(args.taskId,changes)));}
        if(params?.name==='list_engines')return content(JSON.stringify(state.accounts.filter(a=>!deleting.has(a.id)).map(a=>attribution(a))));
        if(params?.name==='launch_task_agent'){
          visibleTask(args.taskId);
          if(permission.delegated>=12)throw Error('Limite de délégation pour ce tour atteinte.');
          permission.delegated++;
          const run=await api.launchAgent({taskId:args.taskId,accountId:args.accountId},permission.owner,caller);
          return content(JSON.stringify({agentId:run.id,taskId:run.taskId,status:run.status}));
        }
        if(params?.name==='get_task_agent'){
          const run=conversation(args.agentId);if(!isAgent(run))throw Error('Agent introuvable.');visibleTask(run.taskId);
          return content(JSON.stringify({agentId:run.id,taskId:run.taskId,...summary(run),result:run.messages.findLast(m=>m.role==='assistant')?.text?.slice(0,30000)||'',error:run.error}));
        }
        if(['list_project_files','read_project_file','write_project_file'].includes(params?.name)){
          if(!caller.projectId)throw Error('Aucun projet associé.');
          if(params.name==='list_project_files')return content(JSON.stringify(await api.projectFiles(caller.projectId,'list',args.path||'')));
          if(params.name==='read_project_file'){const file=await api.projectFiles(caller.projectId,'read',args.path);return content(Buffer.from(file.data,'base64').toString('utf8').slice(0,30000));}
          const value=bounded(args.text,500000,'Document');return content(JSON.stringify(await api.projectFiles(caller.projectId,'put',args.path,Buffer.from(value))));
        }
        if(params?.name==='read_conversation_history')return content(JSON.stringify(historyPage(conversation(permission.conversationId),params.arguments||{})));
        if(params?.name==='list_connectors'&&connectors)return content(JSON.stringify(connectors.available(access().connectorGrants)));
        if(params?.name==='list_connector_tools'&&connectors){
          const {connectorId,offset=0,limit=20,query=''}=params.arguments||{};
          if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>50||typeof query!=='string'||query.length>150)throw Error('Pagination invalide.');
          const catalog=(await connectors.tools(connectorId,access().connectorGrants,permission.job.controller.signal)).filter(t=>(t.name+' '+t.description).toLowerCase().includes(query.toLowerCase()));
          return content(JSON.stringify({total:catalog.length,offset,next:offset+limit<catalog.length?offset+limit:null,tools:catalog.slice(offset,offset+limit)}));
        }
        if((params?.name==='call_connector_tool'||['web_search','web_fetch','generate_image','edit_image','analyze_image'].includes(toolName))&&connectors){
          const c=conversation(permission.conversationId),job=permission.job;
          let args=params.arguments||{};
          if(toolName!=='call_connector_tool'){const {providerId,...toolArgs}=args;args={connectorId:connectors.serviceProvider(toolName,access().connectorGrants,providerId),tool:toolName,arguments:toolArgs};}
          const conn=connectors.available(access().connectorGrants).find(x=>x.id===args.connectorId);
          if(!conn)throw Error('Ce connecteur n’est pas autorisé.');
          const key='connector-'+randomUUID(),label='Connecteur · '+conn.name+' · '+String(args.tool||'').slice(0,150);
          summarizeActivity(job,{key,label,state:'running'},token);job.resourceActivity.set(key,conn.id);
          const signal=job.controller.signal;
          try{
            const response=await connectors.call(conn.id,args.tool,args.arguments||{},access().connectorGrants,{signal,workspaceId:c.id,
              approve:request=>job.approvals.request(request,signal),
              files:{read:async path=>Buffer.from((await runtime.workspace(c.accountId,c.id,'read',path)).data,'base64'),
                write:(name,bytes)=>runtime.workspace(c.accountId,c.id,'upload',name,bytes)}
            });
            summarizeActivity(job,{key,label,state:response?.isError?'error':'completed'},token);
            // Don't forward upstream metadata, approval bindings or credentials.
            return result({content:Array.isArray(response?.content)?response.content:[],...(response?.structuredContent!==undefined?{structuredContent:response.structuredContent}:{}),isError:!!response?.isError});
          }catch(e){summarizeActivity(job,{key,label,state:'error'},token);throw e;}finally{job.resourceActivity.delete(key);}
        }
        if(params?.name==='list_environments'){const result=JSON.stringify((await environmentCatalog()).environments.filter(e=>access().environmentIds.includes(e.id)&&e.state!=='unconfigured'));summarizeActivity(permission.job,{label:'Environnements autorisés',result,state:'completed'},token);return content(result);}
        if(params?.name==='execute_command'){
          const {environmentId,command}=params.arguments||{};
          const eventKey='mcp-'+randomUUID();
          if(!access().environmentIds.includes(environmentId))throw Error('Cet environnement n’est pas autorisé.');
          if(typeof command!=='string'||!command.trim()||command.length>20000)throw Error('Commande invalide.');
          const env=(await allowedEnvironments([environmentId]))[0];
          assertActive();if(!env||!access().environmentIds.includes(environmentId))throw Error('Environnement indisponible ou non autorisé.');
          const label='Commande · '+(env?.name||environmentId);
          summarizeActivity(permission.job,{key:eventKey,label,detail:command,state:'running'},token);permission.job.resourceActivity.set(eventKey,environmentId);
          try{
            const output=environmentId.startsWith('ssh-')?await ssh.command(environmentId,command,'',{timeout:120000}):await environments.command(environmentId,command,{timeout:120000});
            summarizeActivity(permission.job,{key:eventKey,label,detail:command,result:output,state:'completed'},token);
            return content(output||'(commande terminée sans sortie)');
          }catch(e){summarizeActivity(permission.job,{key:eventKey,label,detail:command,result:e.message,state:'error'},token);throw e;}finally{permission.job.resourceActivity.delete(eventKey);}
        }
        return content('Outil inconnu',true);
      }catch(e){return content(e.message,true);}
    },
    close(){closed=true;owners.clear();clearInterval(timer);codex.close();for(const j of jobs.values()){j.cancelled=true;j.controller.abort();j.approvals.cancel();j.transport?.cancel().catch(()=>{});}tokens.clear();},
    cancelOwner:owner=>codex.cancelOwner(owner)
  };
  return api;
}
