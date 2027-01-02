import {writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
const [manager,root,user,group]=process.argv.slice(2);
const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const quote=s=>'"'+s.replace(/[%\\"]/g,c=>c==='%'?'%%':'\\'+c)+'"';
const script=root+'/runtime/native-run.sh';
if(manager==='systemd'){
  writeFileSync(root+'/data/powerpilot.service',`[Unit]
Description=PowerPilot AI
After=network-online.target
[Service]
Type=simple
User=${user}
Group=${group}
WorkingDirectory=${quote(root)}
ExecStart=/bin/sh ${quote(script)}
Restart=on-failure
RestartSec=3
[Install]
WantedBy=multi-user.target
`);
}else if(manager==='colima'){
  writeFileSync(root+'/data/colima.plist',`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>ai.powerpilot.colima</string>
<key>UserName</key><string>${xml(user)}</string>
<key>GroupName</key><string>${xml(group)}</string>
<key>ProgramArguments</key><array><string>/bin/sh</string><string>${xml(root+'/runtime/colima-run.sh')}</string></array>
<key>WorkingDirectory</key><string>${xml(homedir())}</string>
<key>EnvironmentVariables</key><dict><key>HOME</key><string>${xml(homedir())}</string><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>${xml(root+'/data/colima.log')}</string>
<key>StandardErrorPath</key><string>${xml(root+'/data/colima.log')}</string>
</dict></plist>
`);
}else{
  writeFileSync(root+'/data/powerpilot.plist',`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>ai.powerpilot.server</string>
<key>UserName</key><string>${xml(user)}</string>
<key>GroupName</key><string>${xml(group)}</string>
<key>ProgramArguments</key><array><string>/bin/sh</string><string>${xml(script)}</string></array>
<key>WorkingDirectory</key><string>${xml(root)}</string>
<key>EnvironmentVariables</key><dict><key>HOME</key><string>${xml(homedir())}</string></dict>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>${xml(root)}/data/server.log</string>
<key>StandardErrorPath</key><string>${xml(root)}/data/server.log</string>
</dict></plist>
`);
}
