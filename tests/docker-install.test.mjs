import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

function simulate({platform='Darwin',active=false,existingProfile=false,fresh=false}={}){
  const dir=mkdtempSync(join(tmpdir(),'pp-docker-install-'));
  try{
    const runtime=join(dir,'runtime'),data=join(dir,'data'),bin=join(data,'toolchain','bin'),home=join(dir,'home'),log=join(dir,'commands'),ready=join(dir,'ready');
    mkdirSync(runtime);mkdirSync(bin,{recursive:true});mkdirSync(home);writeFileSync(log,'');
    if(active)writeFileSync(ready,'');
    if(existingProfile){mkdirSync(join(home,'.colima/default'),{recursive:true});writeFileSync(join(home,'.colima/default/colima.yaml'),'runtime: docker\n');}
    copyFileSync(resolve('runtime/install-docker.sh'),join(runtime,'install-docker.sh'));
    const mock=(name,body)=>writeFileSync(join(bin,name),'#!/bin/sh\nset -eu\n'+body+'\n',{mode:0o755});
    mock('uname','echo "$MOCK_OS"');
    mock('id','case "$1" in -u) echo 501;; -un|-gn) echo pilot;; esac');
    mock('docker',`case "$*" in
      'context inspect '*) echo "$MOCK_SOCKET";;
      *'compose version'*) exit 0;;
      *info) test -f "$MOCK_READY"; test "\${DOCKER_HOST:-$MOCK_SOCKET}" = "$MOCK_SOCKET";;
      *) exit 1;;
    esac`);
    mock('colima','printf "colima %s\\n" "$*" >> "$MOCK_LOG"; touch "$MOCK_READY"');
    mock('brew',`printf "brew %s\\n" "$*" >> "$MOCK_LOG"
if [ "$1" = install ]; then
  cp "$MOCK_DATA/docker.fixture" "$MOCK_BIN/docker"
  cp "$MOCK_DATA/colima.fixture" "$MOCK_BIN/colima"
fi`);
    if(fresh){
      for(const command of ['docker','colima']){
        copyFileSync(join(bin,command),join(data,command+'.fixture'));
        rmSync(join(bin,command));
      }
    }
    mock('node','printf "node %s\\n" "$*" >> "$MOCK_LOG"; touch "$MOCK_DATA/colima.plist"');
    mock('sudo',`printf 'sudo %s\\n' "$*" >> "$MOCK_LOG"
case "$*" in
  'launchctl print '*) exit 1;;
  'launchctl bootstrap '*) touch "$MOCK_READY";;
  'apt-get install -y docker.io') cp "$MOCK_DATA/docker.fixture" "$MOCK_BIN/docker";;
  'systemctl enable --now docker') touch "$MOCK_READY";;
esac`);
    const socket=platform==='Darwin'?'unix://'+home+'/.colima/default/docker.sock':'unix:///var/run/docker.sock';
    const result=spawnSync('/bin/sh',[join(runtime,'install-docker.sh')],{encoding:'utf8',env:{...process.env,HOME:home,PATH:bin+':'+process.env.PATH,DOCKER_HOST:'',DOCKER_CONTEXT:'',MOCK_OS:platform,MOCK_SOCKET:socket,MOCK_LOG:log,MOCK_READY:ready,MOCK_DATA:data,MOCK_BIN:bin},timeout:5000});
    assert.ifError(result.error);
    let saved='';try{saved=readFileSync(join(data,'docker-host'),'utf8').trim();}catch{}
    return {...result,log:readFileSync(log,'utf8'),saved,socket};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
test('Docker actif : réutilisation du socket local sans changer les services',()=>{
  for(const platform of ['Darwin','Linux']){
    const r=simulate({platform,active:true});assert.equal(r.status,0,r.stderr);
    assert.equal(r.saved,r.socket);assert.equal(r.log,'');
  }
});
test('Colima nouveau : service launchd système et attente du socket',()=>{
  const r=simulate();assert.equal(r.status,0,r.stderr);
  assert.match(r.log,/node runtime\/service-config\.mjs colima/);
  assert.match(r.log,/sudo launchctl bootstrap system \/Library\/LaunchDaemons\/ai\.powerpilot\.colima\.plist/);
  assert.equal(r.saved,r.socket);
});
test('Colima existant arrêté : démarrage sans modifier le profil',()=>{
  const r=simulate({existingProfile:true});assert.equal(r.status,0,r.stderr);
  assert.equal(r.log,'colima start\n');assert.equal(r.saved,r.socket);
});
test('Linux moteur installé mais arrêté : démarrage de Docker Engine',()=>{
  const r=simulate({platform:'Linux'});assert.equal(r.status,0,r.stderr);
  assert.match(r.log,/sudo systemctl enable --now docker/);assert.equal(r.saved,r.socket);
});
test('Mac et Linux sans moteur : installe les dépendances avant le démarrage',()=>{
  const mac=simulate({fresh:true});assert.equal(mac.status,0,mac.stderr);
  assert.match(mac.log,/brew install colima docker/);assert.equal(mac.saved,mac.socket);
  const linux=simulate({platform:'Linux',fresh:true});assert.equal(linux.status,0,linux.stderr);
  assert.match(linux.log,/sudo apt-get install -y docker.io/);assert.equal(linux.saved,linux.socket);
});
test('Plist Colima : utilisateur non root, démarrage au boot et exécution du script dédié',()=>{
  const dir=mkdtempSync(join(tmpdir(),'pp-plist-'));
  try{
    mkdirSync(join(dir,'data'));
    const r=spawnSync(process.execPath,[resolve('runtime/service-config.mjs'),'colima',dir,'pilot','staff'],{encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    const plist=readFileSync(join(dir,'data/colima.plist'),'utf8');
    assert.match(plist,/<key>UserName<\/key><string>pilot<\/string>/);
    assert.match(plist,/<key>RunAtLoad<\/key><true\/>/);
    assert.match(plist,/runtime\/colima-run\.sh/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
