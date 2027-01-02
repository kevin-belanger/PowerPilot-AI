import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync,execFileSync} from 'node:child_process';

function simulate({platform='Darwin',occupied=false,mode='auto',engine='colima',existing='',reachable=true}={}){
  const dir=mkdtempSync(join(tmpdir(),'pp-proxy-'));
  try{
    const bin=join(dir,'bin'),log=join(dir,'commands'),runtime=join(dir,'runtime'),data=join(dir,'data');
    mkdirSync(bin);mkdirSync(runtime);mkdirSync(data);writeFileSync(log,'');
    for(const name of ['proxy.sh','docker-env.sh'])copyFileSync(resolve('runtime',name),join(runtime,name));
    const socket=engine==='colima'?'unix:///Users/pilot/.colima/default/docker.sock':'unix:///var/run/docker.sock';
    writeFileSync(join(data,'docker-host'),socket+'\n');
    const mock=(name,body)=>writeFileSync(join(bin,name),'#!/bin/sh\nset -eu\n'+body+'\n',{mode:0o755});
    for(const name of ['sh','dirname','cat','mkdir'])symlinkSync(execFileSync('/bin/sh',['-c','command -v '+name],{encoding:'utf8'}).trim(),join(bin,name));
    mock('uname','echo "$MOCK_OS"');
    mock('id','echo 501');
    mock(platform==='Darwin'?'lsof':'ss','echo "ports checked" >> "$MOCK_LOG"; if [ "$MOCK_OCCUPIED" = 1 ]; then echo "LISTEN 443"; fi');
    mock('sudo','exec "$@"');
    mock('docker',`printf 'docker %s (%s)\\n' "$*" "$DOCKER_HOST" >> "$MOCK_LOG"
case "$1" in
  info|pull|rm) ;;
  container)
    if [ -z "$MOCK_EXISTING" ]; then exit 1; fi
    case "$4" in *Labels*) echo "$MOCK_EXISTING";; *) echo true;; esac;;
  run)
    case "$*" in *wget*) test "$MOCK_REACHABLE" = 1;; esac;;
  *) exit 1;;
esac`);
    const result=spawnSync('/bin/sh',[join(runtime,'proxy.sh'),mode,'powerpilot.example.ca','8085'],{encoding:'utf8',env:{...process.env,PATH:bin,MOCK_OS:platform,MOCK_LOG:log,MOCK_OCCUPIED:occupied?'1':'0',MOCK_EXISTING:existing,MOCK_REACHABLE:reachable?'1':'0'}});
    assert.ifError(result.error);
    let config='';try{config=readFileSync(join(data,'caddy','Caddyfile'),'utf8');}catch{}
    return {...result,log:readFileSync(log,'utf8'),config};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
test('Colima : Caddy dans Docker, ports publics, cible native et volumes de certificats',()=>{
  const r=simulate();assert.equal(r.status,0,r.stderr);
  assert.match(r.log,/docker pull caddy:2-alpine/);
  assert.match(r.log,/wget .*http:\/\/host\.lima\.internal:8085\/api\/health/);
  assert.match(r.log,/docker run -d .*--restart unless-stopped -p 80:80 -p 443:443/);
  assert.match(r.log,/powerpilot-caddy-data,dst=\/data/);
  assert.match(r.config,/respond \/internal\/\* 404[\s\S]*reverse_proxy host\.lima\.internal:8085/);
});
test('Docker Desktop et Linux : cible adaptée au moteur local',()=>{
  for(const [platform,engine,upstream,network] of [['Darwin','desktop','host.docker.internal','-p 80:80'],['Linux','linux','127.0.0.1','--network host']]){
    const r=simulate({platform,engine});assert.equal(r.status,0,r.stderr);
    assert.ok(r.config.includes('reverse_proxy '+upstream+':8085'));
    assert.ok(r.log.includes(network));
  }
});
test('Port occupé : configuration seulement, aucun pull ou démarrage',()=>{
  const r=simulate({occupied:true});assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/reverse_proxy 127\.0\.0\.1:8085/);
  assert.doesNotMatch(r.log,/docker (run|pull|rm)/);
  assert.notEqual(simulate({occupied:true,mode:'install'}).status,0);
});
test('Configuration seule : aucun appel Docker',()=>{
  const r=simulate({mode:'config'});assert.equal(r.status,0,r.stderr);
  assert.equal(r.log,'');
});
test('Échec de connexion au contrôleur : aucun port publié',()=>{
  const r=simulate({reachable:false});assert.notEqual(r.status,0);
  assert.doesNotMatch(r.log,/docker run -d/);
});
test('Proxy déjà géré : réutilisation et suppression explicite de ce seul conteneur',()=>{
  const r=simulate({existing:'powerpilot.example.ca'});assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/déjà démarré/);assert.doesNotMatch(r.log,/docker (run|pull|rm)/);
  const stop=simulate({existing:'powerpilot.example.ca',mode:'stop'});assert.equal(stop.status,0,stop.stderr);
  assert.match(stop.log,/docker rm -f powerpilot-caddy/);
  assert.doesNotMatch(simulate({mode:'stop'}).log,/docker rm/);
});
