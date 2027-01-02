import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createRequire} from 'node:module';

const renderer=await readFile('app/public/chat-render.js','utf8'),marked=await readFile('app/public/marked.js','utf8');
test('Markdown : tableaux, listes imbriquées, code, liens sûrs et HTML non exécuté',()=>{
  class Node{
    constructor(tag,text=''){this.tag=tag;this.textContent=text;this.children=[];}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    addEventListener(){}
  }
  const document={createElement:tag=>new Node(tag),createTextNode:text=>new Node('#text',text)};
  const ctx=vm.createContext({document,URL});vm.runInContext(marked,ctx);vm.runInContext(renderer,ctx);
  ctx.source='# Titre\n\n**Gras**\n\n- Un\n  - Deux\n\n| A | B |\n| --- | --- |\n| x | y |\n\n```js\nconst n=42;\n```\n\n[correct](https://example.com)\n\n[dangereux](javascript:alert%281%29)\n\n<script>alert(1)</script>';
  const root=vm.runInContext('renderChatMarkdown(source)',ctx);
  const flatten=n=>[n,...n.children.flatMap(flatten)],all=flatten(root);
  assert.ok(all.some(n=>n.tag==='table'));assert.equal(all.filter(n=>n.tag==='ul').length,2);assert.ok(all.some(n=>n.tag==='code'));assert.ok(all.some(n=>n.tag==='strong'));
  assert.equal(all.filter(n=>n.tag==='script').length,0);assert.deepEqual(all.filter(n=>n.tag==='a').map(n=>n.href),['https://example.com/']);
});
const require=createRequire(new URL('../app/package.json',import.meta.url));
let chromium;try{({chromium}=require('playwright'));}catch{}
const executable=process.env.CHROMIUM_PATH||chromium?.executablePath();
test('Agents dans Chromium : navigation, ressources, brouillons, images, survol et mise à jour',{skip:!chromium||!executable||!existsSync(executable),timeout:30000},async()=>{
  const ids=['01234567-0000-4000-8000-000000000001','01234567-0000-4000-8000-000000000002'],accountId='a'.repeat(64);
  const rows=ids.map((id,i)=>({id,name:'Conversation '+(i+1),provider:'codex',accountName:'ChatGPT',accountId,status:'sleeping',updatedAt:Date.now()+i,project:'',projectId:null,messages:[{role:'assistant',text:'**Bienvenue**\n\n```js\nconst x=1;\n```',at:Date.now()}],environmentIds:[],instructions:'',memory:'',draft:'',activity:[],workspace:'/home/node/conversations/'+id}));
  const projectId='01234567-0000-4000-8000-000000000003';
  rows[1].projectId=projectId;rows[1].project='Mon projet';
  let quotaReads=0;const uploads=[],edits=[],png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAZAAAADICAIAAABJdyC1AAACrElEQVR4nO3UQQ0AIBDAsFOCKxzgXwMW+JElTSpgr83aByBhvhcAPDIsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsIAMwwIyDAvIMCwgw7CADMMCMgwLyDAsIMOwgAzDAjIMC8gwLCDDsICMCwjogtsfRaA1AAAAAElFTkSuQmCC','base64');
  let update={state:'available',version:'test',availableVersion:'test-next',online:true,pending:false,current:'a'.repeat(40),latest:'b'.repeat(40),message:'Nouvelle version.'};
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost'),path=url.pathname;
    if(path==='/'||path.startsWith('/assets/')){
      const name=path==='/'?'index.html':path.split('/').at(-1);
      const special={'xterm.js':'app/node_modules/@xterm/xterm/lib/xterm.js','xterm.css':'app/node_modules/@xterm/xterm/css/xterm.css','addon-fit.js':'app/node_modules/@xterm/addon-fit/lib/addon-fit.js'};
      try{const content=await readFile(special[name]||'app/public/'+name);res.writeHead(200,{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':name.endsWith('.png')?'image/png':'text/html'});return res.end(content);}catch{res.writeHead(404);return res.end();}
    }
    let body={};const reqParts=[];for await(const chunk of req)reqParts.push(chunk);
    if(path==='/api/agents/accounts')body=[{id:accountId,name:'ChatGPT',provider:'codex',state:'sleeping'}];
    else if(path==='/api/agents/accounts/'+accountId+'/models')body=[{id:'gpt-test',name:'GPT Test',isDefault:true,efforts:['low','high'],defaultEffort:'low'},{id:'gpt-other',name:'Autre GPT',efforts:['medium']}];
    else if(path==='/api/agents/accounts/'+accountId+'/quota'){quotaReads++;body={primary:{usedPercent:25,windowDurationMins:300,resetsAt:Date.now()/1000+3600},secondary:{usedPercent:60,windowDurationMins:10080}};}
    else if(path==='/api/agents/projects')body=[{id:projectId,name:'Mon projet',description:'',archived:false,conversationCount:1}];
    else if(['/api/agents/tasks','/api/agents/runs'].includes(path))body=[];
    else if(path==='/api/agents/resources')body={environments:[{id:'env1',name:'Ubuntu',kind:'docker',state:'running'}],connectors:[{id:'git1',name:'Git',kind:'git',readOnly:false}]};
    else if(path==='/api/environments')body=[{id:'env1',name:'Ubuntu',state:'running'}];
    else if(path==='/api/remote-environments')body=[];
    else if(path==='/api/connectors')body=[{id:'git1',name:'Git',kind:'git',readOnly:false}];
    else if(path==='/api/agents/conversations')body=rows.map(c=>({...c,messageCount:c.messages.length}));
    else if(path.startsWith('/api/agents/conversations/')){
      const [id,action]=path.split('/').slice(4),row=rows.find(c=>c.id===id);
      if(!row){res.writeHead(404,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Absent'}));}
      body=row;if(action==='edit'){const patch=JSON.parse(Buffer.concat(reqParts).toString());edits.push(patch);Object.assign(row,patch);}
      if(action==='files')body=[{name:'test.txt',type:'file',size:4}];
      if(action==='upload'){const name=url.searchParams.get('name');uploads.push(name);body={path:'attachments/'+name,size:4};}
      if(action==='download'){res.writeHead(200,{'Content-Type':'application/octet-stream'});return res.end(png);}
      if(action==='send'){row.status='running';row.messages.push({role:'user',text:JSON.parse(Buffer.concat(reqParts).toString()).text});body={accepted:true};}
      if(action==='stop'){row.status='interrupted';body={ok:true};}
    }else if(path==='/api/system')body={version:'test',uptime:1,memoryMiB:1,runtime:'test',platform:'test',arch:'test',host:'test',startedAt:new Date().toISOString()};
    else if(path==='/api/update'){if(req.method==='POST'){update={...update,state:'applying',message:'Installation technique…'};body={accepted:true};}else body=update;}
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(body));
  });
  let browser;
  try{
    server.listen(0,'127.0.0.1');await once(server,'listening');browser=await chromium.launch({executablePath:executable,args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('#wbConversations button').filter({hasText:'Conversation 1'}).click();
    const one=page.locator('#chat-'+ids[0]);await one.locator('.chat-code').waitFor();
    assert.equal(await page.locator('#wbTabs').count(),0);assert.equal(await one.locator('[data-role=detach]').count(),0);
    assert.ok((await page.locator('#wbSidebar').boundingBox()).x<(await page.locator('.wb-main').boundingBox()).x);
    assert.ok((await page.locator('#wbContext').boundingBox()).x>(await page.locator('.wb-main').boundingBox()).x);
    const composer=one.locator('[data-role=prompt]');assert.ok((await composer.boundingBox()).height<50);
    await composer.fill('Une ligne\nUne autre ligne\nUne troisième ligne');assert.ok((await composer.boundingBox()).height>50);
    await composer.fill('');
    await page.setViewportSize({width:390,height:844});
    await page.locator('#wbContextToggle').click();await page.locator('#wbContextClose').waitFor();
    await page.locator('#wbContextToggle').click();assert.equal(await page.locator('#wbContext').isVisible(),false);
    await page.locator('#wbContextToggle').click();await page.locator('#wbContextClose').click();assert.equal(await page.locator('#wbContext').isVisible(),false);
    await page.locator('#wbContextToggle').click();await page.locator('#wbDrawerBackdrop').click({position:{x:8,y:100}});assert.equal(await page.locator('#wbContext').isVisible(),false);
    await page.locator('#wbContextToggle').click();await page.keyboard.press('Escape');assert.equal(await page.locator('#wbContext').isVisible(),false);
    assert.ok((await composer.boundingBox()).height<50);
    assert.ok((await one.locator('[data-role=attach]').boundingBox()).width>=40);
    await page.setViewportSize({width:1440,height:960});
    await page.locator('#wbSidebarToggle').click();await page.locator('#wbContextToggle').click();
    const assistant=one.locator('.chat-message.assistant').first(),meta=assistant.locator('.chat-message-meta');
    await page.mouse.move(5,5);assert.equal(await meta.evaluate(n=>getComputedStyle(n).opacity),'0');
    const before=await assistant.boundingBox();await assistant.hover();await page.waitForFunction(()=>getComputedStyle(document.querySelector('.chat-message-meta')).opacity==='1');assert.deepEqual(await assistant.boundingBox(),before);
    await one.locator('[data-role=prompt]').fill('Mon brouillon');
    const project=page.locator('#wbProjects .wb-project-group').first();
    await project.locator('.wb-project-toggle').first().click();assert.equal(await project.locator('.wb-project-children').count(),0);
    await project.locator('.wb-project-toggle').first().click();
    await project.getByRole('button',{name:/Conversation 2/}).click();
    const two=page.locator('#chat-'+ids[1]);await two.waitFor();
    rows[0].messages.push({role:'assistant',text:'Nouveau message',at:Date.now()});rows[0].updatedAt=Date.now();
    await page.locator('#wbConversations .unread').waitFor();
    await page.locator('#wbConversations button').filter({hasText:'Conversation 1'}).click();
    await page.locator('#wbConversations .unread').waitFor({state:'detached'});
    assert.equal(await one.locator('[data-role=prompt]').inputValue(),'Mon brouillon');
    await one.locator('[data-role=environmentToggle]').click();await one.getByLabel('Ubuntu').check();await one.getByRole('button',{name:'Enregistrer les accès'}).click();
    await page.waitForFunction(()=>document.querySelector('.desktop-toast').textContent.includes('enregistrées'));
    assert.ok(edits.some(e=>JSON.stringify(e.environmentIds)==='["env1"]'&&!('connectorGrants'in e)));
    await one.locator('[data-role=connectorToggle]').click();await one.locator('.resource-choice select').selectOption('read');await one.getByRole('button',{name:'Enregistrer les accès'}).click();
    assert.ok(edits.some(e=>e.connectorGrants?.[0]?.mode==='read'&&!('environmentIds'in e)));
    await one.locator('[data-role=configToggle]').click();await one.getByLabel('Instructions',{exact:true}).waitFor();assert.equal(await one.getByLabel('Modèle',{exact:true}).count(),0);assert.equal(await one.getByLabel('Ubuntu').count(),0);
    await one.locator('[data-role=engineToggle]').click();
    await one.getByLabel('Modèle',{exact:true}).selectOption('gpt-test');
    assert.equal(await one.getByLabel('Effort de raisonnement').locator('option[value=medium]').count(),0);
    await one.getByLabel('Effort de raisonnement').selectOption('high');
    await one.getByRole('button',{name:'Appliquer les réglages'}).click();
    await page.waitForFunction(()=>document.querySelector('.engine-notice:not([hidden])')?.textContent.includes('Enregistré'));
    assert.ok(edits.some(e=>e.model==='gpt-test'&&e.effort==='high'));
    await one.getByText('75 % restant',{exact:true}).waitFor();
    const readCount=quotaReads;await one.getByRole('button',{name:'Actualiser le quota'}).click();
    await page.waitForFunction(()=>!document.querySelector('[aria-label="Actualiser le quota"]').disabled);
    assert.ok(quotaReads>readCount);assert.equal(await one.locator('.engine-section pre').count(),0);
    await one.locator('[data-role=panelClose]').click();
    await one.locator('[data-role=prompt]').evaluate((node,b64)=>{const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'collee.png',{type:'image/png'}));node.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));},png.toString('base64'));
    await one.locator('.chat-attachment img').waitFor();await page.waitForFunction(()=>document.querySelector('.chat-attachment img')?.naturalWidth>0);
    assert.equal(uploads.length,0);await one.getByRole('button',{name:'Retirer collee.png'}).click();assert.equal(await one.locator('.chat-attachment').count(),0);
    await one.locator('[data-role=upload]').setInputFiles([{name:'test.txt',mimeType:'text/plain',buffer:Buffer.from('test')},{name:'gardee.png',mimeType:'image/png',buffer:png}]);
    assert.equal(await one.locator('.chat-attachment').count(),2);assert.equal(uploads.length,0);
    assert.equal(await one.locator('[data-role=liveActivity]').isVisible(),false);
    assert.equal(await one.locator('[data-role=activityHistoryToggle]').isVisible(),false);
    await one.locator('[data-role=send]').click();await one.locator('[data-role=stop]').waitFor();
    const live=one.locator('[data-role=liveActivity]');await live.waitFor();
    const action={key:'cmd',label:'Commande locale',detail:'git status',state:'running',at:Date.now(),updatedAt:Date.now()};
    rows[0].activity=[action];rows[0].currentActivity=action;
    await live.getByText('git status',{exact:true}).waitFor();
    const originalMessage=await one.locator('.chat-message.assistant').first().elementHandle();
    action.detail='git diff';action.updatedAt=Date.now();
    await live.getByText('git diff',{exact:true}).waitFor();
    assert.equal(await originalMessage.evaluate(el=>el.isConnected),true);
    await one.locator('[data-role=activityLiveToggle]').click();
    await one.getByText('Journal d’activité',{exact:true}).waitFor();
    await one.locator('.activity-item summary').filter({hasText:'Commande locale'}).waitFor();
    await one.locator('[data-role=panelClose]').click();
    action.state='completed';rows[0].currentActivity=null;
    await live.getByText('En attente du moteur…',{exact:true}).waitFor();
    assert.deepEqual(uploads,['test.txt','gardee.png']);assert.ok(rows[0].messages.at(-1).text.includes('attachments/gardee.png'));assert.ok(!rows[0].messages.at(-1).text.includes('collee.png'));
    await one.locator('.chat-sent-image').waitFor();await page.waitForFunction(()=>document.querySelector('.chat-sent-image')?.naturalWidth>0);
    const picture=await one.locator('.chat-sent-image').boundingBox();assert.ok(picture.width<=210&&picture.height<=145);assert.ok(Math.abs(picture.width/picture.height-2)<0.03);
    const user=one.locator('.chat-message.user').last(),bubble=await user.locator('.chat-user-content').boundingBox(),footer=await user.locator('.chat-message-meta').boundingBox();
    assert.ok(footer.y>=bubble.y+bubble.height);assert.equal(await user.evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
    await one.getByRole('button',{name:'Agrandir gardee.png'}).click();await page.locator('#chatImageViewer[open]').waitFor();
    assert.equal(await page.locator('#chatImageDownload').getAttribute('download'),'gardee.png');await page.locator('#chatImageClose').click();
    assert.equal(await one.locator('[data-role=feedback]').isVisible(),false);
    await one.locator('[data-role=stop]').click();assert.equal(await two.locator('[data-role=prompt]').inputValue(),'');
    await live.waitFor({state:'hidden'});await one.locator('[data-role=activityHistoryToggle]').waitFor();
    await one.locator('[data-role=activityHistoryToggle]').click();
    await one.locator('.activity-item summary').waitFor();await one.locator('[data-role=panelClose]').click();
    await page.locator('#updateNotice').click();await page.locator('#applyUpdate').click();await page.locator('#updateOverlay[open]').waitFor();
    await page.waitForFunction(()=>document.querySelector('#updateOverlayMessage').textContent.includes('Installation'));
    update={...update,state:'rollback',message:'Restauration en cours'};
    await page.waitForFunction(()=>document.querySelector('#updateOverlayMessage').textContent.includes('Restauration'));
    update={...update,state:'error',message:'Version précédente restaurée.'};
    await page.locator('#updateOverlayClose').waitFor();assert.equal(await page.locator('#updateOverlayTechnical').isVisible(),true);
    await page.locator('#updateOverlayClose').click();assert.equal(await page.locator('#updateOverlay[open]').count(),0);
    assert.deepEqual(errors,[]);
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
});

test('Pièces jointes : aperçus locaux, retrait avant transfert, envoi et image dans le fil',async()=>{
  const source=await readFile('app/public/agent-chat.js','utf8');
  class Node{
    constructor(tag='',cls='',text=''){this.tag=tag;this.className=cls;this.textContent=text;this.children=[];this.hidden=false;this.value='';this.listeners={};}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    addEventListener(name,fn){this.listeners[name]=fn;}
    setAttribute(key,value){this[key]=value;}
    click(){return this.listeners.click?.();}
    showModal(){this.open=true;}
    close(){this.open=false;this.listeners.close?.();}
    removeAttribute(k){delete this[k];}
  }
  const nodes=new Map(),uploads=[],calls=[],revoked=[],chatNode=(...args)=>new Node(...args);
  const chatButton=(label,fn,cls)=>{const b=chatNode('button',cls,label);b.addEventListener('click',fn);return b;};
  let seq=0;
  const ctx=vm.createContext({$:id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);},
    window:{addEventListener(){}},chatNode,chatButton,Blob,URL:{createObjectURL:()=>('blob:'+ ++seq),revokeObjectURL:url=>revoked.push(url)},
    agentApi:async(path,body)=>{calls.push({path,body});if(path==='/conversations')return [];return {accepted:true};},
    fetch:async(url,opts)=>{if(opts?.method==='POST'){const name=new globalThis.URL(url,'http://localhost').searchParams.get('name');uploads.push(name);return {ok:true,json:async()=>({path:'attachments/'+name})};}return {ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};},
    setTimeout(){},clearTimeout(){},renderChatMarkdown:text=>chatNode('div','markdown',text),console});
  vm.runInContext(source,ctx);
  vm.runInContext('loadAgentConversations=async()=>{};refreshChat=()=>{};',ctx);
  const fields=new Map(),r=id=>{if(!fields.has(id))fields.set(id,new Node());return fields.get(id);};
  const chat={id:'test',record:{status:'sleeping',accountId:'a'},attachments:[],imageCache:new Map(),r,draftPromise:Promise.resolve(),draftDirty:false};
  ctx.chat=chat;const prompt=r('prompt');prompt.clientWidth=300;prompt.style={};prompt.scrollHeight=34;ctx.fitChatPrompt(chat);assert.equal(prompt.style.height,'34px');prompt.scrollHeight=95;ctx.fitChatPrompt(chat);assert.equal(prompt.style.height,'95px');ctx.files=[Object.assign(new Blob(['img'],{type:'image/png'}),{name:'retirer.png'}),Object.assign(new Blob(['img'],{type:'image/png'}),{name:'garder.png'})];r('prompt').value='Analyse ceci';
  vm.runInContext('stageChatFiles(chat,files)',ctx);
  assert.equal(chat.attachments.length,2);assert.equal(uploads.length,0);assert.equal(r('attachments').children[0].children[0].tag,'img');
  r('attachments').children[0].children.at(-1).click();assert.equal(chat.attachments.length,1);assert.equal(revoked.length,1);
  await vm.runInContext('sendChat(chat)',ctx);
  assert.deepEqual(uploads,['garder.png']);assert.equal(chat.attachments.length,0);assert.equal(r('attachments').hidden,true);assert.equal(r('prompt').value,'');
  const sent=calls.find(c=>c.path.endsWith('/send')).body.text;assert.equal(sent,'Analyse ceci\n\nFichier joint : attachments/garder.png');
  ctx.sent=sent;const body=vm.runInContext('renderUserMessage(chat,sent)',ctx);
  const wrap=body.children[1].children[0],preview=wrap.children[0],image=preview.children[0];
  assert.equal(image.tag,'img');assert.equal(wrap.children[1].textContent,'garder.png');
  await chat.imageCache.get('attachments/garder.png');assert.match(image.src,/^blob:/);
  image.onload();assert.equal(preview.hidden,false);assert.equal(wrap.children[1].hidden,true);
  preview.click();assert.equal(nodes.get('chatImageViewer').open,true);assert.equal(nodes.get('chatImageDownload').download,'garder.png');
  nodes.get('chatImageClose').click();assert.equal(nodes.get('chatImageViewer').open,false);
});

test('Mise à jour : indicateur, dialogue bloquant, reconnexion, restauration et rechargement',async()=>{
  const source=await readFile('app/public/system.js','utf8');
  class Node {
    constructor(){this.hidden=true;this.textContent='';this.listeners={};this.classList={add(){},remove(){},toggle(){}};}
    addEventListener(name,fn){this.listeners[name]=fn;}
    showModal(){this.open=true;}
    close(){this.open=false;}
    append(){}
    setAttribute(){}
  }
  const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};let reloads=0,offline=false;
  let update={state:'available',version:'0.13.3',availableVersion:'0.13.4',online:true,pending:false,current:'a'.repeat(40),latest:'b'.repeat(40),message:'Version disponible.'};
  const ctx=vm.createContext({$,document:{createElement:()=>new Node(),querySelectorAll:()=>[]},setInterval(){},noteDirty:false,noteLoaded:false,AbortSignal,
    fetch:async(url,opts)=>{if(url==='/api/system')return {ok:true,json:async()=>({version:update.version,uptime:0,startedAt:Date.now()})};if(offline)throw Error('offline');
      if(opts?.method==='POST'){update={...update,state:'applying'};return {ok:true,json:async()=>({accepted:true})};}
      return {ok:true,json:async()=>({...update})};},
    location:{reload:()=>reloads++},console});
  vm.runInContext(source,ctx);await new Promise(r=>setImmediate(r));
  assert.equal($('updateNotice').hidden,false);assert.match($('updateNotice').textContent,/disponible/);
  await vm.runInContext("sendUpdate('apply')",ctx);assert.equal($('updateOverlay').open,true);assert.equal($('updateOverlayClose').hidden,true);
  offline=true;await vm.runInContext('refreshUpdate()',ctx);assert.match($('updateOverlayMessage').textContent,/Reconnexion/);assert.equal($('updateOverlay').open,true);
  offline=false;update={...update,state:'rollback',message:'Restauration…'};await vm.runInContext('refreshUpdate()',ctx);assert.match($('updateOverlayMessage').textContent,/Restauration/);
  update={...update,state:'error',message:'La version précédente est restaurée.'};await vm.runInContext('refreshUpdate()',ctx);assert.equal($('updateOverlayClose').hidden,false);assert.equal($('updateOverlayTechnical').hidden,false);
  $('updateOverlayClose').listeners.click();assert.equal($('updateOverlay').open,false);
  update={...update,state:'available'};await vm.runInContext('refreshUpdate()',ctx);await vm.runInContext("sendUpdate('apply')",ctx);
  update={...update,state:'current',version:'0.13.4',current:update.latest};await vm.runInContext('refreshUpdate()',ctx);assert.equal(reloads,1);
});

test('Panneau Moteur : catalogue natif, efforts compatibles, saisie manuelle, quotas périodiques et arrêt hors écran',async()=>{
  const source=await readFile('app/public/agent-chat.js','utf8');
  class Node{
    constructor(tag='',cls='',text=''){this.tag=tag;this.className=cls;this.textContent=text;this.children=[];this.hidden=false;this.disabled=false;this.value='';this.listeners={};this.dataset={};this.classList={toggle(){}};}
    append(...children){for(const child of children){if(child.parentElement)child.parentElement.children=child.parentElement.children.filter(x=>x!==child);child.parentElement=this;this.children.push(child);}}
    replaceChildren(...children){for(const child of this.children)child.parentElement=null;this.children=[];this.append(...children);}
    addEventListener(name,fn){this.listeners[name]=fn;}
    setAttribute(key,value){this[key]=value;}
    click(){return this.listeners.click?.();}
  }
  const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
  const chatNode=(...args)=>new Node(...args),chatButton=(text,fn,cls)=>{const b=chatNode('button',cls,text);b.addEventListener('click',fn);return b;};
  let quotaCalls=0,failQuota=false;
  const recorded=[],ctx=vm.createContext({$,document:{hidden:false},window:{addEventListener(){}},chatNode,chatButton,console,
    agentApi:async(path)=>{if(path.endsWith('/models'))return [{id:'gpt-native',name:'GPT natif',isDefault:true,efforts:['low','high'],defaultEffort:'low'},{id:'gpt-alt',name:'Alternative',efforts:['medium']}];
      if(path.endsWith('/quota')){quotaCalls++;if(failQuota)throw Error('Réseau');return {primary:{usedPercent:25,windowDurationMins:300,resetsAt:2000000000},secondary:{usedPercent:92,windowDurationMins:10080}};}
      if(path==='/accounts')return [{id:'acc',name:'Mon compte',provider:'codex',state:'sleeping'}];return [];},
    setTimeout(){},clearTimeout(){}});
  vm.runInContext(source,ctx);
  const fields=new Map(),r=id=>{if(!fields.has(id))fields.set(id,new Node());return fields.get(id);};
  const chat={id:'test',panel:'engine',panelToken:1,record:{accountId:'acc',accountName:'Mon compte',provider:'codex',status:'sleeping',model:'',effort:''},w:{hidden:false},r};
  ctx.chat=chat;ctx.recorded=recorded;vm.runInContext('editChat=async(id,patch)=>{recorded.push(patch);Object.assign(chat.record,patch);return chat.record;};',ctx);
  await vm.runInContext('renderEnginePanel(chat)',ctx);await new Promise(r=>setImmediate(r));
  const walk=n=>[n,...n.children.flatMap(walk)],all=()=>walk(r('panelContent'));
  const label=t=>all().find(n=>n.tag==='label'&&n.textContent===t).children[0];
  const model=label('Modèle'),effort=label('Effort de raisonnement'),manual=label('Identifiant du modèle');
  assert.equal(model.tag,'select');assert.ok(model.children.some(n=>n.value==='gpt-native'));assert.equal(manual.parentElement.hidden,true);
  assert.equal(quotaCalls,1);assert.ok(all().some(n=>n.textContent==='75 % restant'));assert.ok(all().some(n=>n.textContent==='8 % restant'));
  const meters=all().filter(n=>n.tag==='progress');assert.equal(meters.length,2);assert.deepEqual(meters.map(n=>n.value),[75,8]);assert.deepEqual(meters.map(n=>n['aria-valuetext']),['75 % restant','8 % restant']);assert.equal(all().some(n=>n.tag==='pre'),false);
  model.value='gpt-native';model.listeners.change();assert.deepEqual(effort.children.map(n=>n.value),['','low','high']);effort.value='high';effort.listeners.change();
  const apply=all().find(n=>n.textContent==='Appliquer les réglages');assert.equal(apply.disabled,false);await apply.click();assert.deepEqual(JSON.parse(JSON.stringify(recorded[0])),{model:'gpt-native',effort:'high'});
  model.value='gpt-alt';model.listeners.change();assert.equal(effort.value,'');assert.deepEqual(effort.children.map(n=>n.value),['','medium']);
  model.value='__custom__';model.listeners.change();assert.equal(manual.parentElement.hidden,false);manual.value='gpt-custom';manual.listeners.input();assert.equal(apply.disabled,false);
  chat.record.status='running';chat.enginePanel.sync();assert.equal(apply.disabled,true);chat.record.status='sleeping';chat.enginePanel.sync();
  await vm.runInContext('refreshEngineQuota(chat)',ctx);assert.equal(quotaCalls,1);
  chat.enginePanel.quotaNext=0;await vm.runInContext('refreshEngineQuota(chat)',ctx);assert.equal(quotaCalls,2);
  failQuota=true;await vm.runInContext('refreshEngineQuota(chat,true)',ctx);assert.equal(quotaCalls,3);assert.ok(all().some(n=>n.textContent==='75 % restant'));assert.match(chat.enginePanel.quotaStatus.textContent,/actualisation impossible/);
  chat.w.hidden=true;await vm.runInContext('refreshEngineQuota(chat,true)',ctx);assert.equal(quotaCalls,3);
  chat.w.hidden=false;ctx.document.hidden=true;await vm.runInContext('refreshEngineQuota(chat,true)',ctx);assert.equal(quotaCalls,3);
  // Claude gets documented aliases without a fake quota or a Codex quota request.
  ctx.document.hidden=false;Object.assign(chat.record,{provider:'claude',model:'',effort:''});chat.panelToken++;
  await vm.runInContext('renderEnginePanel(chat)',ctx);assert.ok(label('Modèle').children.some(n=>n.value==='sonnet'));assert.equal(quotaCalls,3);assert.ok(all().some(n=>n.textContent.includes('quota d’abonnement Claude')));
});

test('Activité en cours : action réelle, approbation, attente et historique discret',async()=>{
  const source=await readFile('app/public/agent-chat.js','utf8'),node=()=>({hidden:true,textContent:'',dataset:{},addEventListener(){}});
  const nodes=new Map(),r=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
  const ctx=vm.createContext({$:r,window:{addEventListener(){}}});
  vm.runInContext(source,ctx);
  const c={status:'running',activity:[],currentActivity:null},chat={record:c,r};
  assert.equal(ctx.chatActivityText(c)[0],'En attente du moteur…');
  Object.assign(c,{currentActivity:{label:'Outil · Read',detail:'{"file_path":"/tmp/test.js"}'}});
  ctx.renderChatActivity(chat);assert.equal(r('activityLabel').textContent,'Lecture de fichier');assert.equal(r('activityDetail').textContent,'/tmp/test.js');assert.equal(r('liveActivity').hidden,false);
  c.currentActivity={label:'Commande · Ubuntu',detail:'git status'};ctx.renderChatActivity(chat);assert.equal(r('activityDetail').textContent,'git status');
  c.currentActivity={label:'Connecteur · Gmail · send',detail:'{"body":"privé"}'};ctx.renderChatActivity(chat);assert.equal(r('activityDetail').hidden,true);
  c.approvals=[{}];ctx.renderChatActivity(chat);assert.equal(r('activityLabel').textContent,'Autorisation requise');assert.equal(r('liveActivity').dataset.waiting,'true');
  c.approvals=[];c.status='sleeping';c.activity=[c.currentActivity];ctx.renderChatActivity(chat);assert.equal(r('liveActivity').hidden,true);assert.equal(r('activityHistoryToggle').hidden,false);
  c.activity=[];ctx.renderChatActivity(chat);assert.equal(r('activityHistoryToggle').hidden,true);
});

test('Suppression de conversation : synchronisation des listes et inventaires visibles',async()=>{
  const source=await readFile('app/public/agent-chat.js','utf8'),nodes=new Map(),calls=[];
  const $=id=>{if(!nodes.has(id))nodes.set(id,{hidden:false,addEventListener(){}});return nodes.get(id);};
  const ctx=vm.createContext({$,window:{addEventListener(){}},confirm:()=>true,setTimeout(){},clearTimeout(){},
    agentApi:async(path)=>{calls.push(path);return path==='/conversations'?[]:{ok:true};},
    updateWorkbenchConversations:rows=>calls.push(['workspace',rows.length]),loadEnvironments:()=>calls.push('environments'),loadConnectors:()=>calls.push('connectors')});
  vm.runInContext(source,ctx);
  vm.runInContext("agentConversations=[{id:'test',name:'Test'}];renderConversationManager=()=>{};chatToast=()=>{};",ctx);
  await ctx.deleteChat('test','Test');
  assert.deepEqual(calls,['/conversations/test/remove','/conversations',['workspace',0],'environments','connectors']);
});
