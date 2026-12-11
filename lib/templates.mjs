// Templates contain instructions for making ordinary sections, never live links.
const fail = message => { throw Object.assign(new Error(message), {status:400}); };
const text = (value, max) => typeof value === 'string' && value.length <= max;
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const placeholders = value => [...value.matchAll(/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g)].map(match => match[1]);

export function templateSection(title='Untitled section') {
  return {id:crypto.randomUUID(),title,status:'',priority:'',tags:'',notes:'',deadline:null,scheduled:null,children:[]};
}
export function newTemplate() {
  return {id:crypto.randomUUID(),name:'New template',fields:[],sections:[templateSection()]};
}
export function procurementTemplate() {
  const value=newTemplate();value.name='Procurement';
  value.fields=[{key:'item',label:'Item name',type:'text'},{key:'purchase',label:'Purchase deadline',type:'date'}];
  value.sections=[{...templateSection('Procure {{item}}'),children:[
    {...templateSection('Get {{item}}'),status:'TODO',deadline:{field:'purchase',offset:0}},
    {...templateSection('Expense {{item}}'),status:'TODO',deadline:{field:'purchase',offset:7}},
  ]}];return value;
}
export function validateTemplates(values=[]) {
  if(!Array.isArray(values)||values.length>100)fail('A library can have up to 100 templates.');
  const ids=new Set();let nodes=0;
  for(const value of values){
    if(!value||!text(value.id,100)||!value.id||ids.has(value.id)||!text(value.name,150)||!value.name.trim())fail('Templates need a name and a unique ID.');
    ids.add(value.id);
    if(!Array.isArray(value.fields)||value.fields.length>30)fail('A template can have up to 30 variables.');
    const fields=new Map();
    for(const field of value.fields){
      if(!field||!text(field.key,40)||!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(field.key)||fields.has(field.key)||!text(field.label,100)||!field.label.trim()||!['text','date'].includes(field.type))fail('Variables need a unique key, label, and text or date type.');
      fields.set(field.key,field);
    }
    const checkText=(content,max)=>{
      if(!text(content,max))fail('Template text is too long.');
      for(const key of placeholders(content))if(!fields.has(key))fail('Define the variable “'+key+'” before saving.');
    };
    const nodeIds=new Set();
    function walk(items,depth=0){
      if(!Array.isArray(items)||(items.length&&depth>15))fail('Templates may be nested up to 16 levels.');
      for(const item of items){
        if(++nodes>2000||!item||!text(item.id,100)||!item.id||nodeIds.has(item.id))fail('Invalid or oversized template outline.');
        nodeIds.add(item.id);checkText(item.title,500);checkText(item.notes,20000);checkText(item.tags,3000);
        if(!['','TODO','DONE','CANCELLED'].includes(item.status)||!['','A','B','C'].includes(item.priority))fail('Invalid template task properties.');
        for(const key of ['deadline','scheduled']){
          const date=item[key];if(date==null)continue;
          if(fields.get(date.field)?.type!=='date'||!Number.isInteger(date.offset)||Math.abs(date.offset)>36500)fail('Choose a date variable and a whole number of offset days.');
        }
        walk(item.children,depth+1);
      }
    }
    if(!value.sections?.length)fail('Add at least one section to the template.');
    walk(value.sections);
  }
  return structuredClone(values);
}

export function instantiateTemplate(template,values,{parentDepth=-1}={}) {
  validateTemplates([template]);
  const input=new Map();
  for(const field of template.fields){
    const value=values?.[field.key];
    if(!text(value,2000)||!value.trim())fail('Enter '+field.label+'.');
    if(field.type==='date'&&!validDate(value))fail('Choose a valid date for '+field.label+'.');
    input.set(field.key,value.trim());
  }
  const interpolate=value=>value.replace(/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g,(_match,key)=>input.get(key));
  const date=rule=>{
    if(!rule)return '';
    const day=new Date(input.get(rule.field)+'T12:00:00Z');day.setUTCDate(day.getUTCDate()+rule.offset);
    const result=day.toISOString().slice(0,10);if(!validDate(result))fail('The calculated date is out of range.');return result;
  };
  function walk(items,depth){
    if(items.length&&depth>15)fail('This template would exceed the document’s 16 section levels.');
    return items.map(item=>{
      const title=interpolate(item.title),tags=[...new Set(interpolate(item.tags).split(',').map(t=>t.trim()).filter(Boolean))];
      if(title.length>500||tags.length>30||tags.some(t=>t.length>100))fail('The inserted title or tags are too long. Use shorter variable values.');
      return {id:crypto.randomUUID(),title,status:item.status,priority:item.priority,deadline:date(item.deadline),scheduled:date(item.scheduled),tags,collapsed:false,
        body:{type:'doc',content:interpolate(item.notes).split('\n').map(line=>({type:'paragraph',...(line?{content:[{type:'text',text:line}]}:{})}))},children:walk(item.children,depth+1)};
    });
  }
  return walk(template.sections,parentDepth+1);
}

// Keep both versions if an imported template has since been edited elsewhere.
export function mergeTemplates(current=[],incoming=[]) {
  const result=validateTemplates(current);
  for(const value of validateTemplates(incoming)){
    const same=result.find(t=>t.id===value.id);
    if(same&&JSON.stringify(same)===JSON.stringify(value))continue;
    result.push(same?{...value,id:crypto.randomUUID(),name:(value.name+' (imported)').slice(0,150)}:value);
  }
  return validateTemplates(result);
}
