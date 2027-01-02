import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

const installer=resolve('install.sh');
const marker='/tmp/.com.apple.dt.CommandLineTools.installondemand.in-progress';
const updates=`* Label: Command Line Tools for Xcode-16.2
        Title: Command Line Tools for Xcode, Version: 16.2
* Label: Command Line Tools for Xcode-16.4
        Title: Command Line Tools for Xcode, Version: 16.4
* Label: Safari27.3.1SequoiaAuto-27.3.1
* Label: macOS Sequoia 15.8.5-24H350
* Label: macOS 27.3.1-26C91`;

function simulate({platform='Darwin',installed=false,catalog=updates,failInstall=false,failList=false}={}){
  const dir=mkdtempSync(join(tmpdir(),'pp-install-'));
  try{
    const bin=join(dir,'bin'),log=join(dir,'commands'),ready=join(dir,'ready');
    mkdirSync(bin);writeFileSync(log,'');if(installed)writeFileSync(ready,'');
    const mock=(name,body)=>writeFileSync(join(bin,name),'#!/bin/sh\nset -eu\n'+body+'\n',{mode:0o755});
    mock('uname','printf "%s\\n" "$MOCK_PLATFORM"');
    mock('id','echo 501');
    // The marker operations are mocked too: the test never modifies the real /tmp marker.
    mock('sudo',`printf 'sudo %s\\n' "$*" >> "$MOCK_LOG"
case "$1" in touch|rm) exit 0;; esac
exec "$@"`);
    mock('xcode-select',`if [ "$1" = -p ]; then test -f "$MOCK_READY"; else test "$*" = "--switch /Library/Developer/CommandLineTools"; fi`);
    mock('softwareupdate',`case "$1" in
  --list) printf 'list\\n' >> "$MOCK_LOG"; test "$MOCK_FAIL_LIST" = 0; printf '%s\\n' "$MOCK_CATALOG";;
  --install) test "$MOCK_FAIL_INSTALL" = 0; touch "$MOCK_READY";;
  *) exit 1;;
esac`);
    mock('python3','test -f "$MOCK_READY"');
    mock('git',`case "$1" in
  --version) test -f "$MOCK_READY";;
  ls-remote) exit 0;;
  clone)
    printf 'clone %s\\n' "$2" >> "$MOCK_LOG"
    mkdir -p "$3"
    printf '%s\\n' 'printf "powerpilot %s\\\\n" "$*" >> "$MOCK_LOG"' > "$3/powerpilot";;
  *) exit 1;;
esac`);
    mock('apt-get','printf "apt-get %s\\n" "$*" >> "$MOCK_LOG"');
    const result=spawnSync('/bin/sh',[installer],{encoding:'utf8',env:{...process.env,PATH:bin+':'+process.env.PATH,POWERPILOT_DIR:join(dir,'PowerPilotAI'),MOCK_PLATFORM:platform,MOCK_LOG:log,MOCK_READY:ready,MOCK_CATALOG:catalog,MOCK_FAIL_INSTALL:failInstall?'1':'0',MOCK_FAIL_LIST:failList?'1':'0'}});
    assert.ifError(result.error);
    return {...result,log:readFileSync(log,'utf8')};
  }finally{rmSync(dir,{recursive:true,force:true});}
}

test('macOS sans outils, avec stub Git : installe seulement Xcode CLT 16.4 puis clone',()=>{
  const r=simulate();
  assert.equal(r.status,0,r.stderr);
  assert.deepEqual(r.log.trim().split('\n'),[
    'sudo touch '+marker,'list','sudo softwareupdate --install Command Line Tools for Xcode-16.4',
    'sudo xcode-select --switch /Library/Developer/CommandLineTools','sudo rm -f '+marker,
    'clone https://github.com/kevin-belanger/PowerPilot-AI.git','powerpilot install'
  ]);
});

test('macOS : versions comparées numériquement, mises à niveau système et versions beta ignorées',()=>{
  const r=simulate({catalog:updates+`\n* Label: Command Line Tools for Xcode 16.10-16.10\n* Label: Command Line Tools for Xcode 17 beta-17.0\n* Label: Command Line Tools for Xcode-16.9`});
  assert.equal(r.status,0,r.stderr);
  assert.match(r.log,/sudo softwareupdate --install Command Line Tools for Xcode 16\.10-16\.10\n/);
});

test('macOS avec outils déjà installés : aucune installation Apple ni demande sudo avant le clone',()=>{
  const r=simulate({installed:true});
  assert.equal(r.status,0,r.stderr);
  assert.match(r.log,/^clone /);
  assert.doesNotMatch(r.log,/sudo|list/);
});

test('macOS : sans outil compatible, échec explicite et nettoyage du marqueur sans mise à niveau',()=>{
  const r=simulate({catalog:'* Label: macOS 27.3.1-26C91'});
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/Aucun outil Apple compatible/);
  assert.ok(r.log.includes('sudo rm -f '+marker));
  assert.doesNotMatch(r.log,/--install|clone/);
});

test('macOS : échec Software Update, nettoyage du marqueur et aucun clone',()=>{
  for(const options of [{failInstall:true},{failList:true}]){
    const r=simulate(options);
    assert.notEqual(r.status,0);
    assert.ok(r.log.includes('sudo rm -f '+marker));
    assert.doesNotMatch(r.log,/clone|--switch/);
  }
});

test('Linux avec Git : conserve le parcours direct sans opération macOS',()=>{
  const r=simulate({platform:'Linux',installed:true});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.log,'clone https://github.com/kevin-belanger/PowerPilot-AI.git\npowerpilot install\n');
});
