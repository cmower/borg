import test from 'node:test';
import assert from 'node:assert/strict';
import {documentPlace,destinations,sameDirectory} from '../lib/destinations.mjs';

const id='0bafcdef01234321';
const locations={
  roots:[{id:'',name:'Borg'},{id,name:'Org'},{id:'2',name:'Solo.org',kind:'file'},{id:'3',name:'Offline',offline:true}],
  directories:[{rootId:'',relative:'Work'},{rootId:id,relative:'Research/Equipment'},{rootId:'2',relative:'Invalid'}]
};
const workspace={folders:[{id:'f1',name:'Work',parentId:''}],documentFolders:{'Sample.org':'f1'}};

test('move choices distinguish on-disk and sidebar folders with the same name and exclude files and offline links',()=>{
  const choices=destinations(locations,workspace);
  assert.deepEqual(choices.map(c=>c.label),['Borg','Borg / Work','Borg / Work · Borg folder','Org','Org / Research / Equipment']);
  assert.deepEqual(choices[2].place,documentPlace('Sample.org',workspace));
  assert.equal(sameDirectory(choices[1].place,choices[2].place),false);
  assert.equal(sameDirectory(choices[0].place,choices[2].place),true);
  assert.deepEqual(choices[4].place,documentPlace('@'+id+'/Research/Equipment/Note.borg',workspace));
  assert.equal(sameDirectory(choices[0].place,choices[3].place),false);
});
