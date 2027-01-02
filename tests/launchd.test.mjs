import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

function simulate(action,{platform='Darwin',bootstrapFailures=0,stoppingPolls=0,loaded=true}={}){
  const dir=mkdtempSync(join(tmpdir(),'pp-launchd-'));
  try{
    const runtime=join(dir,'runtime'),bin=join(dir,'data','toolchain','bin'),log=join(dir,'log'),counter=join(dir,'count');
    mkdirSync(runtime);mkdirSync(bin,{recursive:true});writeFileSync(log,'');writeFileSync(counter,'0');
    copyFileSync(resolve('powerpilot'),join(dir,'powerpilot'));
    copyFileSync(resolve('runtime/docker-env.sh'),join(runtime,'docker-env.sh'));
    const mock=(name,body)=>writeFileSync(join(bin,name),'#!/bin/sh\nset -eu\n'+body+'\n',{mode:0o755});
    mock('uname','echo "$MOCK_OS"');
    mock('id','echo 501');
    mock('sudo','exec "$@"');
    mock('sleep','printf "sleep %s\\n" "$*" >> "$MOCK_LOG"');
    mock('systemctl','printf "systemctl %s\\n" "$*" >> "$MOCK_LOG"');
    mock('launchctl',`printf 'launchctl %s\\n' "$*" >> "$MOCK_LOG"
n=$(cat "$MOCK_COUNTER")
case "$1" in
  bootstrap)
    printf '%s' "$((n+1))" > "$MOCK_COUNTER"
    test "$n" -ge "$MOCK_FAILURES" || { echo "Bootstrap failed: 5" >&2; exit 5; };;
  print)
    printf '%s' "$((n+1))" > "$MOCK_COUNTER"
    test "$MOCK_LOADED" = 1 && test "$n" -le "$MOCK_POLLS";;
  bootout) ;;
  *) exit 1;;
esac`);
    const result=spawnSync('/bin/sh',[join(dir,'powerpilot'),action],{encoding:'utf8',env:{...process.env,MOCK_OS:platform,MOCK_LOG:log,MOCK_COUNTER:counter,MOCK_FAILURES:String(bootstrapFailures),MOCK_POLLS:String(stoppingPolls),MOCK_LOADED:loaded?'1':'0'}});
    assert.ifError(result.error);
    return {...result,log:readFileSync(log,'utf8')};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
test('launchd : bootstrap réessayé après une erreur temporaire',()=>{
  const r=simulate('start',{bootstrapFailures:2});
  assert.equal(r.status,0,r.stderr);
  assert.equal((r.log.match(/launchctl bootstrap/g)||[]).length,3);
  assert.equal((r.log.match(/sleep 1/g)||[]).length,2);
  assert.equal(r.stderr,'');
});
test('launchd : attente de la disparition du service après bootout',()=>{
  const r=simulate('stop',{stoppingPolls:2});
  assert.equal(r.status,0,r.stderr);
  assert.match(r.log,/launchctl bootout system\/ai\.powerpilot\.server/);
  assert.equal((r.log.match(/sleep 1/g)||[]).length,2);
});
test('launchd : service déjà arrêté et erreurs persistantes',()=>{
  const stopped=simulate('stop',{loaded:false});assert.equal(stopped.status,0);
  assert.doesNotMatch(stopped.log,/bootout/);
  const failed=simulate('start',{bootstrapFailures:99});assert.notEqual(failed.status,0);
  assert.match(failed.stderr,/Bootstrap failed: 5/);
  assert.equal((failed.log.match(/launchctl bootstrap/g)||[]).length,6);
});
test('Linux reste sur systemd',()=>{
  const r=simulate('start',{platform:'Linux'});
  assert.equal(r.status,0);assert.equal(r.log,'systemctl start powerpilot.service\n');
});
