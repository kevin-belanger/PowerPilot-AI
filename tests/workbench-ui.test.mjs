import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

class Element{
  constructor(tag='',cls='',text=''){this.tag=tag;this.className=cls;this.textContent=text;this.value='';this.children=[];this.listeners={};this.hidden=false;this.disabled=false;this.checked=false;this.dataset={};this.attributes={};}
  get classList(){return {contains:n=>this.className.split(' ').includes(n),add:n=>{if(!this.classList.contains(n))this.className+=(this.className?' ':'')+n;},remove:n=>{this.className=this.className.split(' ').filter(x=>x!==n).join(' ');},toggle:(n,v)=>{(v??!this.classList.contains(n))?this.classList.add(n):this.classList.remove(n);}};}
  append(...items){for(const x of items){if(x instanceof Element){x.remove();x.parent=this;}this.children.push(x);}}
  replaceChildren(...items){for(const x of this.children)if(x instanceof Element)x.parent=null;this.children=[];this.append(...items);}
  remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null;}}
  addEventListener(name,fn){this.listeners[name]=fn;}
  setAttribute(k,v){this.attributes[k]=v;}
  querySelectorAll(selector){
    const matches=x=>selector==='input:checked'?x.tag==='input'&&x.checked:selector.startsWith('.')?x.classList.contains(selector.slice(1)):selector.split(',').includes(x.tag);
    const all=[];function scan(n){for(const x of n.children){if(!(x instanceof Element))continue;if(matches(x))all.push(x);scan(x);}}scan(this);return all;
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  click(){return this.listeners.click?.({target:this,preventDefault(){}});}
}
const code=await readFile('app/public/workbench.js','utf8'),html=await readFile('app/public/index.html','utf8');
const tick=()=>new Promise(r=>setImmediate(r));
test('Interface unifiée : création rapide, projets repliables, messages non lus, tâche et lancement',async()=>{
  const nodes=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([,id])=>[id,new Element()]));
  const $=id=>{assert.ok(nodes.has(id),id);return nodes.get(id);};
  const account={id:'engine1',name:'Codex',provider:'codex',state:'sleeping'},projects=[],tasks=[],runs=[],conversations=[],requests=[];
  const storage=new Map(),chatWindows=new Map(),wins=[],openApps=new Set(),desktop=new Element();
  let ctx,seq=0,mobile=false;const documentEvents={};
  const projectStats=p=>({...p,conversationCount:conversations.filter(c=>c.projectId===p.id).length,taskCount:tasks.filter(t=>t.projectId===p.id).length,agentCount:runs.filter(r=>r.projectId===p.id).length});
  const json=x=>JSON.parse(JSON.stringify(x)),agentApi=async(path,body)=>{
    requests.push({path,body:body?json(body):undefined});
    if(path==='/accounts')return [account];
    if(path==='/projects')if(body){const p={id:'p'+(++seq),...body,archived:false};projects.push(p);return projectStats(p);}else return projects.map(projectStats);
    if(path==='/tasks')if(body){const t={id:'t'+(++seq),...body,status:body.status||'todo',runs:[],projectName:projects.find(p=>p.id===body.projectId)?.name||'',blocked:false};tasks.push(t);return t;}else return tasks.slice();
    if(path==='/runs')if(body){const t=tasks.find(t=>t.id===body.taskId);const r={id:'r'+(++seq),kind:'agent',name:t.title,taskId:t.id,projectId:t.projectId,accountId:body.accountId,accountName:'Codex',provider:'codex',status:'queued'};runs.push(r);t.status='queued';return r;}else return runs.slice();
    if(path==='/conversations'&&body){const c={id:'c'+(++seq),kind:'conversation',...body,name:body.name||'Nouvelle conversation',accountName:'Codex',provider:'codex',status:'sleeping',updatedAt:Date.now(),messageCount:0};conversations.push(c);return c;}
    return [];
  };
  const chatNode=(tag,cls,text)=>new Element(tag,cls,text),chatButton=(label,fn,cls)=>{const n=new Element('button',cls,label);n.addEventListener('click',fn);return n;};
  const renderChatMarkdown=text=>new Element('div','markdown',text);
  const run=source=>vm.runInContext(source,ctx);
  async function openChat(id){
    let c=chatWindows.get(id);
    if(!c){
      const record=conversations.concat(runs).find(r=>r.id===id),w=new Element('section','window chat-window');w.id='chat-'+id;w.hidden=true;w.onClose=()=>{chatWindows.delete(id);ctx.workbenchChatClosed(id);};
      c={id,record,w,r:()=>null};chatWindows.set(id,c);wins.push(w);desktop.append(w);
    }
    ctx.openWorkbenchChat(c);return c;
  }
  ctx=vm.createContext({$,document:{createTextNode:t=>t,addEventListener:(name,fn)=>{documentEvents[name]=fn;}},matchMedia:()=>({matches:mobile}),chatWindows,wins,openApps,desktop,active:null,
    chatNode,chatButton,renderChatMarkdown,agentApi,engineLabel:x=>x,chatStates:{sleeping:'En veille',queued:'En attente',running:'En cours'},
    openChat,openApp:id=>{const c=[...chatWindows.values()].find(c=>c.w.id===id);if(c){openApps.add(id);c.w.hidden=false;}},
    refreshChat(){},chatToast(){},updateDock(){},focusNext(){},setMaxButton(){},setInterval(){},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    loadAgentConversations:async preferred=>{ctx.updateWorkbenchConversations(conversations.slice());if(preferred)await openChat(preferred);},
    renderConnectorGrants:async()=>()=>[],envApi:async()=>[],chatPath:(id,action)=>'/conversations/'+id+(action?'/'+action:''),
    confirm:()=>true,prompt:()=>'',console
  });
  vm.runInContext(code,ctx);await tick();await tick();
  const pane=$('wbPane'),form=()=>pane.querySelector('form'),field=(title)=>form().children.find(x=>x.textContent===title)?.children[0],clickText=(root,text)=>root.children.find(x=>x.textContent===text)?.click(),submit=()=>form().listeners.submit({preventDefault(){}});
  assert.ok(form());assert.equal(field('Moteur IA').value,'engine1');
  await submit();assert.equal(conversations.length,1);assert.equal(requests.find(r=>r.path==='/conversations'&&r.body).body.projectId,null);
  assert.equal(storage.get('powerpilot.engine'),'engine1');assert.equal($('wbChatHost').hidden,false);assert.equal(nodes.has('wbTabs'),false);assert.equal($('wbConversations').children.length,1);
  await $('wbNewProject').click();field('Nom').value='Mon projet';field('Instructions communes').value='Consignes';await submit();assert.equal(projects.length,1);assert.equal($('wbBreadcrumb').textContent,'Mon projet');
  run("wbFormNav('newChat',{projectId:wb.projects[0].id})");field('Nom (facultatif)').value='Projet chat';await submit();
  assert.equal(conversations[1].projectId,projects[0].id);assert.equal($('wbConversations').children.length,1);
  const projectGroup=()=>$('wbProjects').children[0],nested=()=>projectGroup().children[1];
  assert.equal(nested().children[0].children[1].textContent,'Projet chat');
  assert.ok(nested().children[0].classList.contains('selected'));
  await projectGroup().children[0].children[0].click();assert.equal(nested(),undefined);
  await projectGroup().children[0].children[0].click();assert.equal(nested().children.length,1);
  conversations[0].messageCount=2;conversations[0].assistantMessageCount=1;ctx.updateWorkbenchConversations(conversations.slice());
  assert.ok($('wbConversations').children[0].classList.contains('unread'));
  await $('wbConversations').children[0].click();assert.ok(!$('wbConversations').children[0].classList.contains('unread'));
  assert.equal(chatWindows.size,2);await nested().children[0].click();
  run("wbFormNav('taskForm',{projectId:wb.projects[0].id,sourceConversationId:wb.conversations[1].id})");
  field('Titre').value='Développer';field('Objectif / description').value='Créer un module';await submit();
  assert.equal(tasks[0].title,'Développer');assert.equal(tasks[0].sourceConversationId,conversations[1].id);
  run("wbFormNav('runForm',{taskId:wb.tasks[0].id})");await tick();
  assert.equal(field('Moteur IA').value,'engine1');await submit();
  assert.equal(runs.length,1);assert.equal(requests.find(r=>r.path==='/runs'&&r.body).body.inheritFrom,conversations[1].id);assert.equal(chatWindows.size,3);
  await $('wbAllRuns').click();assert.match(pane.children[0].children[0].textContent,/Agents autonomes/);
  assert.ok(pane.children.some(row=>row.classList.contains('wb-row')));
  await $('wbContextToggle').click();assert.equal($('workbench').classList.contains('wb-context-hidden'),true);
  mobile=true;ctx.wbCloseDrawers();
  assert.equal($('wbDrawerBackdrop').hidden,true);
  await $('wbContextToggle').click();assert.equal($('wbContextToggle').attributes['aria-expanded'],'true');
  assert.equal($('wbDrawerBackdrop').hidden,false);
  await $('wbContextToggle').click();assert.equal($('wbContextToggle').attributes['aria-expanded'],'false');await $('wbContextToggle').click();
  await $('wbContextClose').click();assert.equal($('wbContextToggle').attributes['aria-expanded'],'false');assert.equal($('wbDrawerBackdrop').hidden,true);
  await $('wbContextToggle').click();await $('wbSidebarToggle').click();assert.equal($('wbContextToggle').attributes['aria-expanded'],'false');assert.equal($('wbSidebarToggle').attributes['aria-expanded'],'true');
  await $('wbDrawerBackdrop').click();assert.equal($('wbSidebarToggle').attributes['aria-expanded'],'false');
  await $('wbContextToggle').click();documentEvents.keydown({key:'Escape',preventDefault(){}});assert.equal($('wbDrawerBackdrop').hidden,true);
  await $('wbContextToggle').click();$('wbContextBody').listeners.click({target:{closest:()=>true}});assert.equal($('wbContextToggle').attributes['aria-expanded'],'false');
  // Deleting a recent conversation must update the home view without replacing the quick-create form.
  await $('wbHome').click();const recent=pane.querySelector('.wb-recent-conversations'),draft=field('Nom (facultatif)');
  assert.equal(recent.querySelectorAll('.wb-row').length,2);draft.value='Nom en cours de saisie';
  conversations.splice(0,1);ctx.updateWorkbenchConversations(conversations.slice());
  assert.equal(recent.querySelectorAll('.wb-row').length,1);assert.equal(field('Nom (facultatif)'),draft);assert.equal(draft.value,'Nom en cours de saisie');
  conversations.splice(0);ctx.updateWorkbenchConversations([]);
  assert.equal(recent.hidden,true);assert.equal(field('Nom (facultatif)'),draft);


});


test('Navigation à gauche, contexte à droite : grille et tiroirs mobiles',async()=>{
  const css=await readFile('app/public/workbench.css','utf8');
  assert.match(css,/\.wb-sidebar\{grid-column:1;grid-row:1/);
  assert.match(css,/\.wb-context\{grid-column:3;grid-row:1/);
  assert.match(css,/#workbench\.wb-sidebar-hidden\{grid-template-columns:0 minmax\(0,1fr\) 235px\}/);
  assert.match(css,/#workbench\.wb-context-hidden\{grid-template-columns:285px minmax\(0,1fr\) 0\}/);
  assert.match(css,/\.wb-sidebar\{left:0;right:auto\}\.wb-context\{right:0;left:auto\}/);
  const toolbar=html.match(/<header class="wb-toolbar">[^]*?<\/header>/)[0];
  assert.ok(toolbar.indexOf('wbSidebarToggle')<toolbar.indexOf('wbBreadcrumb'));
  assert.ok(toolbar.indexOf('wbContextToggle')>toolbar.indexOf('wbBreadcrumb'));
  assert.match(html,/<aside class="wb-context" id="wbContext"[^>]*>\s*<div class="wb-context-head">.*id="wbContextClose"/);
  assert.match(css,/\.wb-context-body\{[^}]*overflow:auto/);assert.match(css,/\.wb-drawer-backdrop:not\(\[hidden\]\)\{[^}]*z-index:4/);
});
