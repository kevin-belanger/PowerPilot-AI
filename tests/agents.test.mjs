import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PassThrough} from 'node:stream';
import {setTimeout as delay} from 'node:timers/promises';
import {createAgents} from '../app/agents.mjs';
import {createAgentRuntimes,quote} from '../app/agent-runtimes.mjs';

const localId='a'.repeat(64),remoteId='ssh-'+'b'.repeat(32),nativeId='01234567-89ab-4def-8123-456789abcdef';
const waitFor=async fn=>{for(let i=0;i<200;i++){const value=await fn();if(value)return value;await delay(10);}throw Error('Timed out');};

test('Agents : comptes dédiés, reprise native, MCP filtré, deux tours maximum, interruption et persistance',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'powerpilot-agents-'));const runs=[],commands=[],leases=new Set(),removed=[],workspaceCalls=[],documents=[],migrations=[];let agents,removeError=false,migrateError=false;
  const engines={
    environments:{list:async()=>[{id:localId,name:'Docker',state:'running'}],command:async(id,cmd)=>{commands.push([id,cmd]);return 'local output';}},
    ssh:{listRemotes:()=>[{id:remoteId,name:'SSH',kind:'remote',state:'running'}],command:async(id,cmd)=>{commands.push([id,cmd]);return 'remote output';}}
  };
  const runtimeFactory=(_docker,{account})=>({
    ensure:async id=>account(id),
    status:async()=>({state:'sleeping'}),
    lease:id=>{const key=Symbol(id);leases.add(key);return ()=>leases.delete(key);},
    sweep:async()=>{},
    migrate:async id=>{if(migrateError)throw Error('Migration indisponible');migrations.push(id);},
    writeContext:async(id,cid,docs)=>{documents.push({id,cid,docs});},
    workspace:async(...args)=>{workspaceCalls.push(args);return {};},
    remove:async id=>{account(id);if(removeError)throw Error("Volume indisponible");removed.push(id);},
    command:async(id,script)=>{if(script.includes('claude auth status'))return JSON.stringify({loggedIn:true,authMethod:'claude.ai'});if(script.includes('printf installed'))return 'installed';return '';},
    stdio:async()=>{
      const stdin=new PassThrough(),stdout=new PassThrough();
      stdin.on('data',raw=>{
        const request=JSON.parse(raw);if(request.id===undefined)return;
        const result=request.method==='account/read'?{account:{type:'chatgpt',email:'test@example.com'}}:request.method==='model/list'?{data:[{model:'gpt-test',supportedReasoningEfforts:[{reasoningEffort:'high'}]}]}:request.method==='account/rateLimits/read'?{rateLimits:{primary:{usedPercent:10,windowDurationMins:300,resetsAt:10000}}}:{};
        stdout.write(JSON.stringify({id:request.id,result})+'\n');
      });
      return {stdin,stdout,close(){stdin.end();stdout.end();}};
    },
    startTurn:async(id,cid,argv,token)=>{
      const stdout=new PassThrough(),stderr=new PassThrough();
      let finish;const done=new Promise(r=>{finish=r;});
      const run={id,cid,argv,token,stdout,stderr,done,finish(code=0){stdout.end();stderr.end();finish(code);},async cancel(){this.cancelled=true;this.finish(143);}};
      runs.push(run);return run;
    }
  });
  const connectorId='01234567-0000-4000-8000-000000000001',connectorGrants=[{id:connectorId,mode:'write'}];
  const serviceId='01234567-0000-4000-8000-000000000002';let serviceEnabled=false;
  const connectors={
    defaults:()=>serviceEnabled?[{id:serviceId,mode:'write'}]:[],
    serviceTools:g=>g.some(x=>x.id===serviceId)?[{name:'web_search',inputSchema:{type:'object'}}]:[],
    serviceProvider:(_name,g)=>{if(!g.some(x=>x.id===serviceId))throw Error('Non autorisé');return serviceId;},
    validate:g=>g||[],
    available:g=>g.filter(x=>[connectorId,serviceId].includes(x.id)).map(x=>x.id===serviceId?{id:x.id,name:'Recherche',kind:'searxng',service:true,access:x.mode}:{id:x.id,name:'Courrier',kind:'mail',access:x.mode}),
    tools:async(id,g)=>{if(!g.some(x=>x.id===id))throw Error('Non autorisé');return [{name:'send',description:'Envoi',inputSchema:{type:'object'},readOnly:false}];},
    call:async(_id,tool,args,g,{approve,signal})=>{
      if(_id===serviceId){assert.ok(g.some(x=>x.id===serviceId));assert.equal(tool,'web_search');return {content:[{type:'text',text:'resultat web'}],isError:false};}
      assert.ok(g.some(x=>x.id===connectorId));assert.equal(tool,'send');
      const reply=await approve({message:'Envoyer à '+args.to,schema:{type:'object',properties:{choice:{type:'string',enum:['allow','deny']}},required:['choice']}});
      if(reply.action!=='accept'||reply.content.choice!=='allow'||signal.aborted)throw Error('Refusé');
      return {content:[{type:'text',text:'contenu-confidentiel'}],isError:false};
    }
  };
  const options={...engines,runtimeFactory,connectors,version:'test',idleMs:100,maxConcurrent:2};
  try{
    agents=await createAgents(dir,options);
    const codex=await agents.createAccount({name:'Codex Plus',provider:'codex'}),claude=await agents.createAccount({name:'Claude Pro',provider:'claude'});
    assert.notEqual(codex.id,claude.id);
    const c=await agents.createConversation({accountId:codex.id,name:'Docker agent',instructions:'Mes consignes',environmentIds:[localId],connectorGrants});
    const d=await agents.createConversation({accountId:claude.id,name:'SSH agent',environmentIds:[remoteId]});
    const third=await agents.createConversation({accountId:codex.id,name:'Sans accès'});
    const scratch=await agents.createConversation({accountId:codex.id});
    assert.equal(scratch.autoTitle,true);
    await agents.editConversation(scratch.id,{name:'Essai paramètres',project:'Laboratoire',pinned:true,draft:'Brouillon',model:'gpt-test',effort:'high',memory:'Mémoire',environmentIds:[localId]});
    const edited=agents.getConversation(scratch.id);
    assert.equal(edited.project,'Laboratoire');assert.equal(edited.draft,'Brouillon');assert.equal(edited.memory,'Mémoire');assert.equal(edited.model,'gpt-test');assert.deepEqual(edited.environmentIds,[localId]);
    await agents.editConversation(scratch.id,{archived:true});await assert.rejects(()=>agents.send(scratch.id,{text:'Test'},'owner'),{status:409});
    assert.equal(agents.listConversations('Laboratoire')[0].id,scratch.id);
    await agents.removeConversation(scratch.id);assert.deepEqual(workspaceCalls[0],[codex.id,scratch.id,'remove']);
    // A model list, quota refresh and native run can start at the same time.
    const catalogue=agents.models(codex.id),quota=agents.quota(codex.id);
    await agents.send(c.id,{text:'Premier message'},'owner');
    const [modelRows,limits]=await Promise.all([catalogue,quota]);
    assert.deepEqual(modelRows,[{id:'gpt-test',name:'gpt-test',efforts:['high']}]);assert.equal(limits.primary.usedPercent,10);
    await agents.send(d.id,{text:'Bonjour'},'owner');
    await assert.rejects(()=>agents.send(third.id,{text:'Troisième'},'owner'),{status:409});
    await waitFor(()=>runs.length===2);
    await assert.rejects(()=>agents.removeAccount(codex.id),{status:409});
    await assert.rejects(()=>agents.switchEngine(c.id,{accountId:claude.id}),{status:409});
    await assert.rejects(()=>agents.removeConversation(c.id),{status:409});
    await assert.rejects(()=>agents.editConversation(c.id,{instructions:'Changement'}),{status:409});
    assert.deepEqual(removed,[]);
    const first=runs.find(r=>r.cid===c.id),second=runs.find(r=>r.cid===d.id);
    assert.equal(first.argv[0],'codex');assert.equal(second.argv[0],'claude');assert.notEqual(first.token,second.token);
    await assert.rejects(()=>agents.mcp('Bearer bad',{id:1,method:'tools/list'}),{status:403});
    const call=(run,name,args={})=>agents.mcp('Bearer '+run.token,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}});
    const list=await call(first,'list_environments');
    assert.equal(JSON.parse(list.result.content[0].text)[0].id,localId);
    assert.equal((await call(first,'execute_command',{environmentId:remoteId,command:'whoami'})).result.isError,true);
    assert.equal((await call(second,'execute_command',{environmentId:remoteId,command:'whoami'})).result.content[0].text,'remote output');
    assert.deepEqual(commands,[[remoteId,'whoami']]);
    assert.equal(JSON.parse((await call(first,'list_connectors')).result.content[0].text)[0].id,connectorId);
    assert.deepEqual(JSON.parse((await call(second,'list_connectors')).result.content[0].text),[]);
    assert.equal((await call(second,'call_connector_tool',{connectorId,tool:'send',arguments:{to:'test@example.com'}})).result.isError,true);
    assert.equal(JSON.parse((await call(first,'list_connector_tools',{connectorId})).result.content[0].text).tools[0].name,'send');
    const pending=call(first,'call_connector_tool',{connectorId,tool:'send',arguments:{to:'test@example.com'}});
    const approval=await waitFor(()=>agents.getConversation(c.id).approvals[0]);
    assert.equal(agents.listConversations().find(x=>x.id===c.id).approvalCount,1);
    assert.throws(()=>agents.answerApproval(d.id,{id:approval.id,action:'accept',content:{choice:'allow'}}),{status:404});
    agents.answerApproval(c.id,{id:approval.id,action:'accept',content:{choice:'allow'}});
    assert.equal((await pending).result.content[0].text,'contenu-confidentiel');
    assert.equal(agents.getConversation(c.id).approvals.length,0);
    assert.ok(agents.getConversation(c.id).activity.some(x=>x.label==='Connecteur · Courrier · send'&&x.state==='completed'));
    assert.doesNotMatch(JSON.stringify(agents.getConversation(c.id).activity),/contenu-confidentiel|test@example.com/);

    serviceEnabled=true;
    assert.ok((await agents.mcp('Bearer '+first.token,{id:1,method:'tools/list'})).result.tools.some(t=>t.name==='web_search'));
    assert.equal((await call(first,'web_search',{query:'test'})).result.content[0].text,'resultat web');
    await agents.editConversation(c.id,{excludedConnectorIds:[serviceId]});
    assert.equal((await call(first,'web_search',{query:'test'})).result.isError,true);
    assert.equal((await call(second,'web_search',{query:'test'})).result.content[0].text,'resultat web');
    serviceEnabled=false;
    first.stdout.write(JSON.stringify({type:'thread.started',thread_id:nativeId})+'\n');
    first.stdout.write(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'Réponse 1'}})+'\n');
    first.stdout.write(JSON.stringify({type:'item.started',item:{type:'command_execution',id:'cmd',command:'ls'}})+'\n');
    await waitFor(()=>agents.getConversation(c.id).currentActivity?.key==='cmd');
    assert.equal(agents.getConversation(c.id).currentActivity.detail,'ls');
    first.stdout.write(JSON.stringify({type:'item.completed',item:{type:'command_execution',id:'cmd',command:'ls',aggregated_output:'test',exit_code:0}})+'\n');
    await waitFor(()=>agents.getConversation(c.id).currentActivity===null);
    first.stdout.write(JSON.stringify({type:'turn.completed',usage:{input_tokens:100,output_tokens:10}})+'\n');first.finish();
    second.stdout.write(JSON.stringify({type:'system',subtype:'init',session_id:nativeId})+'\n');
    await waitFor(()=>agents.getConversation(c.id).status==='sleeping');
    assert.equal(agents.getConversation(c.id).sessionId,nativeId);assert.equal(agents.getConversation(c.id).currentActivity,null);
    assert.equal(agents.getConversation(c.id).messages.at(-1).text,'Réponse 1');
    assert.equal(agents.getConversation(c.id).usage.input_tokens,100);
    assert.ok(agents.getConversation(c.id).activity.some(a=>a.label==='Commande locale'));
    assert.ok(agents.getConversation(d.id).activity.some(a=>a.label.startsWith('Commande · SSH'))||agents.getConversation(d.id).status==='running');
    const branch=await agents.branchConversation(c.id,{index:1});
    assert.equal(branch.sessionId,null);assert.equal(branch.messages.length,1);assert.equal(agents.getConversation(c.id).messages.length,2);
    assert.equal(agents.listConversations('Premier message').length,2);
    await agents.removeConversation(branch.id);
    await assert.rejects(()=>call(first,'list_environments'),{status:403});
    await agents.stop(d.id);
    await waitFor(()=>agents.getConversation(d.id).status==='interrupted');
    assert.equal(second.cancelled,true);
    await agents.send(c.id,{text:'Suite'},'owner');await waitFor(()=>runs.length===3);
    assert.ok(runs[2].argv.includes('resume'));assert.ok(runs[2].argv.includes(nativeId));
    runs[2].stdout.write(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'Réponse 2'}})+'\n'+JSON.stringify({type:'turn.completed'})+'\n');runs[2].finish();
    await waitFor(()=>agents.getConversation(c.id).status==='sleeping');
    assert.equal(leases.size,0);
    assert.equal(agents.getConversation(c.id).messages.length,4);
    agents.close();agents=await createAgents(dir,options);
    assert.equal(agents.getConversation(c.id).messages.at(-1).text,'Réponse 2');
    assert.equal((await agents.listAccounts()).length,2);
    assert.equal((await agents.listAccounts()).find(a=>a.id===codex.id).conversationCount,2);
    await agents.editConversation(c.id,{model:'gpt-test',effort:'high',memory:'Une mémoire durable',draft:'Mon brouillon'});
    migrateError=true;
    await assert.rejects(()=>agents.switchEngine(c.id,{accountId:claude.id}),/Migration indisponible/);
    assert.equal(agents.getConversation(c.id).accountId,codex.id);
    migrateError=false;
    const switched=await agents.switchEngine(c.id,{accountId:claude.id});
    assert.equal(switched.id,c.id);assert.equal(switched.accountId,claude.id);assert.equal(switched.sessionId,null);
    assert.deepEqual(switched.environmentIds,[localId]);assert.deepEqual(switched.connectorGrants,connectorGrants);assert.equal(switched.memory,'Une mémoire durable');assert.equal(switched.draft,'Mon brouillon');
    assert.equal(switched.model,'');assert.equal(switched.effort,'');assert.equal(switched.messages.length,4);
    assert.equal(switched.messages[1].engine.provider,'codex');assert.equal(switched.engineHistory[0].sessionId,nativeId);
    assert.deepEqual(migrations,[codex.id]);assert.equal(switched.workspace,agents.getConversation(c.id).workspace);
    await agents.send(c.id,{text:'Continue avec Claude'},'owner');await waitFor(()=>runs.length===4);
    const transfer=runs[3];assert.equal(transfer.argv[0],'claude');assert.ok(!transfer.argv.includes('--resume'));assert.ok(!transfer.argv.includes(nativeId));
    assert.match(transfer.argv.at(-1),/POWERPILOT_CONTEXT/);
    const docs=documents.findLast(x=>x.id===claude.id&&x.cid===c.id).docs;
    assert.match(docs['POWERPILOT_CONTEXT.md'],/Premier message/);assert.match(docs['POWERPILOT_CONTEXT.md'],/Réponse 2/);
    assert.match(docs['MEMORY.md'],/Une mémoire durable/);
    const history=JSON.parse((await call(transfer,'read_conversation_history',{offset:0,limit:2})).result.content[0].text);
    assert.equal(history.total,5);assert.equal(history.messages[0].text,'Premier message');assert.equal(history.next,2);
    assert.equal(JSON.parse((await call(transfer,'read_conversation_history',{messageIndex:1})).result.content[0].text).text,'Réponse 1');
    assert.equal((await call(transfer,'read_conversation_history',{offset:-1})).result.isError,true);
    transfer.stdout.write(JSON.stringify({type:'result',session_id:nativeId,result:'Réponse Claude'})+'\n');transfer.finish();
    await waitFor(()=>agents.getConversation(c.id).status==='sleeping');
    assert.equal(agents.getConversation(c.id).messages.at(-1).engine.provider,'claude');
    const back=await agents.switchEngine(c.id,{accountId:codex.id});assert.equal(back.sessionId,null);assert.equal(back.engineHistory.length,2);
    removeError=true;
    await assert.rejects(()=>agents.removeAccount(codex.id),/Volume indisponible/);
    assert.equal(agents.listConversations().length,3);
    assert.equal((await agents.listAccounts()).length,2);
    removeError=false;
    assert.deepEqual(await agents.removeAccount(codex.id),{ok:true,preservedConversations:2,deletedConversations:0});
    assert.deepEqual(removed,[codex.id]);
    assert.equal(agents.getConversation(c.id).accountId,null);assert.equal(agents.getConversation(c.id).status,'unassigned');
    assert.deepEqual(agents.getConversation(c.id).connectorGrants,connectorGrants);assert.equal(agents.getConversation(c.id).messages.length,6);assert.equal(agents.getConversation(third.id).status,'unassigned');
    await assert.rejects(()=>agents.send(c.id,{text:'Sans moteur'},'owner'),{status:409});
    await agents.workspace(c.id,'list');assert.deepEqual(workspaceCalls.at(-1),[null,c.id,'list','',undefined]);
    assert.equal(agents.getConversation(d.id).accountId,claude.id);
    await assert.rejects(()=>agents.createConversation({accountId:codex.id,name:'Impossible'}),{status:404});
    agents.close();agents=await createAgents(dir,options);
    assert.deepEqual((await agents.listAccounts()).map(a=>a.id),[claude.id]);
    assert.equal(agents.listConversations().length,3);
    assert.equal((await agents.switchEngine(c.id,{accountId:claude.id})).accountId,claude.id);
    assert.doesNotMatch(await readFile(join(dir,'agents/state.json'),'utf8'),new RegExp(first.token));
  }finally{agents?.close();await rm(dir,{recursive:true,force:true});}
});

test('Conteneur IA : fichiers natifs montés, volume de compte isolé, veille et réveil',async()=>{
  let clock=0,config,started=0,stopped=0,exists=false,running=false,volumeExists=false,foreign=false;const removedVolumes=[];
  const id='c'.repeat(64);
  const container={
    async inspect(){if(!exists)throw Object.assign(Error('missing'),{statusCode:404});return {Config:{Labels:{'io.powerpilot.ai-account':foreign?'autre':id}},State:{Running:running}};},
    async start(){started++;running=true;},
    async stop(){stopped++;running=false;},
    async remove(options){assert.equal(options.force,true);exists=false;running=false;},
    async exec(options){return {async start(){const stream=new PassThrough();setImmediate(()=>{stream.write('ok');stream.end();});return stream;},async inspect(){return {ExitCode:0};}};}
  };
  const docker={getContainer:()=>container,getVolume:name=>({async inspect(){if(!volumeExists)throw Object.assign(Error('missing'),{statusCode:404});return {};},async remove(){if(!volumeExists)throw Object.assign(Error("missing"),{statusCode:404});removedVolumes.push(name);volumeExists=false;}}),getImage:()=>({inspect:async()=>{}}),createContainer:async options=>{config=options;exists=true;volumeExists=true;return container;},modem:{demuxStream:(stream,stdout)=>stream.pipe(stdout,{end:false})}};
  const nativeDir=await mkdtemp(join(tmpdir(),'pp-native-account-'));
  const runtime=createAgentRuntimes(docker,{dataDir:nativeDir,account:x=>{assert.equal(x,id);return {id,provider:'codex'};},hostDir:'/srv/powerpilot',sharedPath:'/srv/powerpilot/data/shared',now:()=>clock,idleMs:100});
  await runtime.ensure(id);
  assert.equal(started,1);assert.equal(config.User,'root'); // only the idle supervisor; CLI commands execute as node
  assert.equal(config.HostConfig.NetworkMode,'bridge');
  assert.equal(config.Labels['io.powerpilot.environment'],undefined);
  assert.ok(config.HostConfig.Mounts.some(m=>m.Type==='volume'&&m.Target==='/home/node'));
  assert.deepEqual(config.HostConfig.Mounts.filter(m=>m.Source===join(nativeDir,'conversations')).map(m=>m.Target),['/conversations','/home/node/conversations']);
  assert.ok(config.HostConfig.Mounts.some(m=>m.Target==='/powerpilot/mcp-bridge.mjs'&&m.ReadOnly));
  assert.ok(config.HostConfig.Mounts.some(m=>m.Target==='/shared'));
  const release=runtime.lease(id);await assert.rejects(()=>runtime.remove(id),{status:409});assert.equal(exists,true);clock=200;await runtime.sweep([id]);assert.equal(stopped,0);
  release();clock=301;await runtime.sweep([id]);assert.equal(stopped,1);assert.equal((await runtime.status(id)).state,'sleeping');
  await runtime.ensure(id);assert.equal(started,2);assert.equal((await runtime.status(id)).state,'running');
  foreign=true;await assert.rejects(()=>runtime.remove(id),{status:409});assert.equal(volumeExists,true);assert.equal(exists,true);
  foreign=false;
  await runtime.remove(id);assert.equal(exists,false);assert.equal(volumeExists,false);
  assert.deepEqual(removedVolumes,['powerpilot-ai-account-'+id+'-home']);
  await runtime.remove(id);assert.equal(removedVolumes.length,1);
  await rm(nativeDir,{recursive:true,force:true});
  assert.equal(quote("a'b"),"'a'\\''b'");
});
