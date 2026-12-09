export const defaultSettings={accent:'#1772d0',page:'#ffffff',sidebar:'#f0f6fd',fontSize:15,sidebarWidth:290,documentWidth:1100,compact:true,emacs:false};
export const themePresets={Blue:{accent:'#1772d0',page:'#ffffff',sidebar:'#f0f6fd'},Sage:{accent:'#327655',page:'#fcfdfb',sidebar:'#edf4ec'},Lavender:{accent:'#7353ad',page:'#ffffff',sidebar:'#f2eef9'},Sand:{accent:'#986427',page:'#fffdf8',sidebar:'#f7efdf'}};
export function validateSettings(value={}){
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid settings.');
  const result={...defaultSettings};
  for(const key of ['accent','page','sidebar'])if(value[key]!==undefined){if(!/^#[\da-f]{6}$/i.test(value[key]))throw new Error('Invalid theme colour.');result[key]=value[key];}
  for(const [key,min,max] of [['fontSize',13,22],['sidebarWidth',250,400],['documentWidth',760,1600]])if(value[key]!==undefined){if(!Number.isInteger(value[key])||value[key]<min||value[key]>max)throw new Error('Invalid layout size.');result[key]=value[key];}
  for(const key of ['compact','emacs'])if(value[key]!==undefined){if(typeof value[key]!=='boolean')throw new Error('Invalid preference.');result[key]=value[key];}
  return result;
}
export function themeVariables(settings){
  const s=validateSettings(settings),dark=hex=>{const c=hex.slice(1).match(/../g).map(n=>parseInt(n,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722<.35;};
  return {'--blue':s.accent,'--page':s.page,'--sidebar':s.sidebar,'--ink':dark(s.page)?'#e6edf5':'#25384b','--sidebar-ink':dark(s.sidebar)?'#e6edf5':'#405870','--navy':dark(s.page)?'#e6edf5':'#233e59','--muted':dark(s.page)?'#acbac8':'#718398','--soft':`color-mix(in srgb, ${s.accent} 10%, ${s.page})`,'--line':`color-mix(in srgb, ${s.accent} 20%, ${s.page})`,'--sidebar-width':s.sidebarWidth+'px','--document-width':s.documentWidth+'px','--writing-size':s.fontSize+'px'};
}
