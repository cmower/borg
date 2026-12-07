import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {validateFolder} from '../packaging/validate-folder.mjs';

test('installer accepts existing notes, Unicode and spaces without altering documents',async t=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'borg-install-validation-'));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  const app=path.join(temp,'App'),notes=path.join(temp,'My notes – café');
  await fs.mkdir(notes);await fs.writeFile(path.join(notes,'existing.borg'),'keep me');
  assert.equal(await validateFolder(notes,app),await fs.realpath(notes));
  assert.equal(await fs.readFile(path.join(notes,'existing.borg'),'utf8'),'keep me');
  assert.deepEqual(await fs.readdir(notes),['existing.borg']);
  await assert.rejects(validateFolder('',app));
  await assert.rejects(validateFolder('relative/path',app));
  await assert.rejects(validateFolder(app,app));
  await assert.rejects(validateFolder(path.join(app,'notes'),app));
  await assert.rejects(validateFolder(temp,app));
  await assert.rejects(validateFolder(path.join(notes,'existing.borg'),app));
});

test('installer rejects document folders linked into the app',async t=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'borg-install-links-'));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  const app=path.join(temp,'App'),linked=path.join(temp,'Linked notes');await fs.mkdir(app);
  await fs.symlink(app,linked,process.platform==='win32'?'junction':'dir');
  await assert.rejects(validateFolder(linked,app),/links to the application/);
});
