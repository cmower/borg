import path from 'node:path';
import os from 'node:os';
export function preferencesDirectory(desktop=false,env=process.env,platform=process.platform,home=os.homedir()){
  if(env.BORG_SETTINGS_DIR)return env.BORG_SETTINGS_DIR;
  const name=desktop?'Borg Desktop':'Borg';
  return platform==='win32'?path.join(env.LOCALAPPDATA||path.join(home,'AppData','Local'),name):platform==='darwin'?path.join(home,'Library','Application Support',name):path.join(env.XDG_CONFIG_HOME||path.join(home,'.config'),desktop?'borg-desktop':'borg');
}
