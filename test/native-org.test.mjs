import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNativeOrg, patchNativeOrg} from '../lib/native-org.mjs';
import {validateDocument, section, flatten} from '../lib/model.mjs';
import {completionDates} from '../lib/review.mjs';
import {linkedTarget, documentHref} from '../lib/links.mjs';

const options = {id:'@1234567890abcdef/project/Work.org'};
const parse = (source, settings = options) => validateDocument(parseNativeOrg(source, settings).document);
const edit = (source, fn) => {
  const before = parse(source), after = structuredClone(before);
  fn(after.sections[0], after);
  return patchNativeOrg(source, before, validateDocument(after), options);
};
const paragraph = text => ({type:'paragraph', content:[{type:'text',text}]});
const intro = (...lines) => ({type:'doc', content:lines.map(paragraph)});
const sample = [
  '\uFEFF# -*- mode: org; coding: utf-8 -*-',
  '#+title:   Work  ',
  '#+SEQ_TODO: NEXT(n) WAIT(w@/!) | SENT(s!) CANCELED(c@)',
  '#+FILETAGS: :work:',
  '',
  '*  WAIT\t[#A]  Ship α          :team:urgent:  ',
  '  SCHEDULED: <2026-12-07 Mon 14:00-17:00>   DEADLINE: <2026-12-09 Wed 10:30 -2d>',
  ':PROPERTIES:', '  :CUSTOM_ID: delivery', ':ID: stable', ':OWNER:  Zoe  ', ':END:',
  ':LOGBOOK:', '- State "WAIT" from "NEXT" [2026-12-04 Fri 09:41]', ':END:',
  'One normal note',
  '',
  '3)   [x] Item',
  '   +  [-]  Child',
  '   +  [ ]  Last   ',
  '',
  '#+begin_src python :exports results :var x=3',
  '* SENT Not an outline heading',
  'DEADLINE: <2030-01-01 Tue>',
  '#+TITLE: fake',
  '#+end_src',
  '| A | B |', '|---+---|', '| 1 | 2 |',
  '#+TBLFM: $2=$1+1',
  '',
  '** NEXT Prepare', 'text', '',
  '* SENT Archive', 'CLOSED: [2026-12-03 Thu 15:10]', 'Tail'
].join('\r\n').replace('text\r\n', 'text\n');

test('open and save is an exact identity for native files including empty, plain and unusual Org', () => {
  for (const source of ['', '\ufeff', '\n\n', '\ufeff   \r\n\n', '#+TITLE:   \n', 'Plain\rno heading\r',
    '*', '*   ', '*** title   :x:\r\n*****  child\r\n', '# no heading', '* 旅\n文字\n\n',
    sample, sample + '\r\n', '* A\n#+BEGIN_special\n* Hidden\n#+END_special\n* B',
    '#+BEGIN_SRC js\n* Unclosed', '*  Demo\n:PROPERTIES:\n:ID: foo\n* Second',
    '* TODO A\nSCHEDULED: <2026-02-31>\n:PROPERTIES:\n:KEY: something\n:END:\n',
    Array.from({length:35}, (_,i) => '*'.repeat(i+1) + ' Nested').join('\n')]) {
    const doc = parse(source);
    assert.deepEqual(parse(source), doc);
    assert.equal(patchNativeOrg(source, doc, structuredClone(doc), options), source);
  }
});

test('native workflows, planning, code, stable IDs and drawers stay separate', () => {
  const {document, anchors} = parseNativeOrg(sample, options);
  const [task, archive] = document.sections;
  assert.equal(document.title, 'Work');
  assert.equal(document.sections.length, 2);
  assert.equal(task.children.length, 1);
  assert.equal(task.orgKeyword, 'WAIT');
  assert.equal(task.status, 'TODO');
  assert.equal(task.title, 'Ship α');
  assert.equal(task.priority, 'A');
  assert.deepEqual(task.tags, ['team', 'urgent']);
  assert.equal(task.scheduled, '2026-12-07');
  assert.equal(task.deadline, '2026-12-09');
  assert.equal(archive.completedOn, '2026-12-03');
  assert.equal(anchors.delivery, task.id);
  assert.equal(anchors.stable, task.id);
  assert.deepEqual(task.body.content.map(node => node.type), ['paragraph','taskList','codeBlock','table']);
  assert.equal(parse(sample.replace('*  WAIT', '* NEXT Before\n*  WAIT')).sections[1].id, task.id);
  assert.deepEqual(flatten(parse(sample.replace('Ship α', 'New title')).sections).map(s => s.id),
    flatten(document.sections).map(s => s.id));
});

test('writes only changed heading fields and dates, retaining spacing, casing, times and warnings', () => {
  assert.equal(edit(sample, (task, doc) => {
    doc.title = 'Changed';
    Object.assign(task, {title:'Post β', priority:'B', scheduled:'2026-12-08', deadline:'2026-12-11', tags:['next','urgent']});
  }), sample.replace('   Work  ', '   Changed  ').replace('[#A]  Ship α', '[#B]  Post β').replace(':team:', ':next:')
    .replace('2026-12-07 Mon', '2026-12-08 Tue').replace('2026-12-09 Wed', '2026-12-11 Fri'));
  assert.equal(edit(sample, task => { task.collapsed = true; }), sample);
  assert.equal(edit(sample, task => { task.status = 'CANCELLED'; task.cancelledOn = '2026-12-11'; }),
    sample.replace('WAIT\t', 'CANCELED\t').replace(' -2d>', ' -2d> CLOSED: [2026-12-11 Fri]'));
  assert.equal(edit(sample, (_, doc) => { doc.sections[1].status = 'TODO'; }),
    sample.replace('SENT Archive', 'NEXT Archive').replace('CLOSED: [2026-12-03 Thu 15:10]\r\n', ''));
  assert.equal(edit(sample, task => { task.deadline = ''; }), sample.replace('   DEADLINE: <2026-12-09 Wed 10:30 -2d>', ''));
});

test('new planning lines precede drawers and changing multiple fields respects source ordering', () => {
  const source = '* TODO Task\r\n:PROPERTIES:\r\n:ID: a\r\n:END:\r\n';
  assert.equal(edit(source, task => { task.deadline = '2026-12-10'; }), source.replace(':PROPERTIES:', 'DEADLINE: <2026-12-10 Thu>\r\n:PROPERTIES:'));
  const plan = '* DONE Task\n  DEADLINE: <2026-12-01>  CLOSED: [2026-12-03 Thu 12:00]  SCHEDULED: <2026-12-02 Wed>\n';
  assert.equal(edit(plan, task => { task.deadline = ''; task.status = 'TODO'; task.scheduled = '2026-12-13'; }),
    '* TODO Task\n  SCHEDULED: <2026-12-13 Sun>\n');
  assert.equal(edit('* Item', task => { task.status = 'TODO'; task.priority = 'C'; task.tags = ['foo']; }),
    '* TODO [#C] Item :foo:');
  assert.equal(edit('* TODO Item :foo:', task => { task.status = ''; task.tags = []; }), '* Item');
});

test('a checkbox changes one character despite editor default attributes and nested numbered lists', () => {
  const result = edit(sample, task => {
    const [p, list, code, table] = task.body.content;
    p.attrs = {textAlign:'left'};
    code.attrs.pythonInterpreter = '';
    table.content[0].content[0].attrs = {colspan:1, rowspan:1, colwidth:null, backgroundColor:null};
    list.content[0].content[1].content[1].attrs = {checked:true, partial:false};
  });
  assert.equal(result, sample.replace('+  [ ]', '+  [X]'));
});

test('Tiptap cursor paragraphs after checklists never accumulate on successive autosaves', () => {
  for (const ending of ['', '\n', '\r\n', '\r\n\r\n', '\n\n#+FOOTER: keep\n']) {
    const source = '* Tasks\r\n- [ ] Test' + ending;
    let text = source, saved = parse(source);
    for (const checked of [true, false, true, false]) {
      const next = structuredClone(saved), blocks = next.sections[0].body.content;
      blocks[0].content[0].attrs = {checked, partial:false};
      if (blocks.length === 1) blocks.push({type:'paragraph',attrs:{textAlign:'left'}});
      text = patchNativeOrg(text, saved, next, options);
      assert.equal(text, checked ? source.replace('[ ]','[X]') : source);
      saved = next;
    }
  }
  assert.equal(edit(sample, task => {
    task.body.content[1].content[0].attrs.checked = false;
    task.body.content.push({type:'paragraph',attrs:{textAlign:'left'}});
  }), sample.replace('3)   [x]', '3)   [ ]'));
});

test('adding and removing a checklist item keeps original bullet style and casing', () => {
  const source = '* Things\r\n  +  [x]  alpha  \r\n  +  [-]  omega';
  const inserted = edit(source, task => {
    task.body.content[0].content.splice(1,0,{
      type:'taskItem',attrs:{checked:false,partial:false},content:[paragraph('new')]
    });
  });
  assert.equal(inserted, source.replace('  +  [-]', '  +  [ ]  new\r\n  +  [-]'));
  assert.equal(edit(inserted, task => { task.body.content[0].content.splice(1,1); }), source);
});

test('edit, append and remove visual notes without rewriting adjacent Org syntax', () => {
  const result = edit(sample, task => {
    task.body.content[0].content[0].text = 'An edited note';
    task.body.content.splice(1,0,paragraph('New paragraph'));
  });
  assert.equal(result, sample.replace('One normal note\r\n\r\n', 'An edited note\r\n\r\nNew paragraph\r\n'));
  const plain = 'first\n\nsecond\nthird\n';
  assert.equal(edit(plain, (_, doc) => { doc.body.content.splice(1,1); }), 'first\n\nthird\n');
  assert.equal(edit('', (_, doc) => { doc.body = intro('Hello'); }), 'Hello');
  assert.equal(edit('#+TITLE: Notes\n', (_, doc) => { doc.body = intro('Hello'); }), '#+TITLE: Notes\nHello\n');
  assert.equal(edit('* Task\n:PROPERTIES:\n:ID: ABC\n:END:', task => { task.body.content = [paragraph('Hello')]; }),
    '* Task\n:PROPERTIES:\n:ID: ABC\n:END:\nHello');
});

test('relative links never escape their root, fetch files or expose absolute paths', () => {
  const source = '* Links\n[[file:../work.org][Work]]\n[[#thing][Here]]\n[[id:xyz][ID]]\n[[file:next.org::#item][Next]]\n' +
    '[[file:../../outside.org][No]]\n[[file:/absolute.org]]\n[[file:C:/path.org]]\n[[elisp:(danger)]]\n[[file:image.png]]\n' +
    '* Other\n:PROPERTIES:\n:CUSTOM_ID: thing\n:ID: xyz\n:END:\n';
  const [links, target] = parse(source).sections;
  const targets = links.body.content.map(node => linkedTarget(node.content[0].marks?.[0]?.attrs.href));
  assert.equal(targets[0].id, '@1234567890abcdef/work.org');
  assert.equal(targets[1].sectionId, target.id);
  assert.equal(targets[2].sectionId, target.id);
  assert.equal(targets[3].sectionId, parse('* A\n:PROPERTIES:\n:CUSTOM_ID: item\n:END:').sections[0].id);
  assert.deepEqual(targets.slice(4), Array(5).fill(null));
  const addLink = href => edit('* Links', task => {
    task.body.content = [{type:'paragraph', content:[{type:'text',text:'Work',marks:[{type:'link',attrs:{href}}]}]}];
  });
  assert.equal(addLink(documentHref('@1234567890abcdef/work.org')), '* Links\n[[file:../work.org][Work]]');
  assert.throws(() => addLink(documentHref('@0000000000000000/work.org')), /source view/);
});

test('moves retain raw section contents, nested depths, file footer and terminal newline convention', () => {
  const source = '#+TITLE: Demo\n* First\n:PROPERTIES:\n:ID: first\n:END:\n** Child\nnotes\n* Last\nBody\n# Local Variables:\n# End:';
  const moved = edit(source, (first, doc) => {
    doc.sections.shift();
    doc.sections[0].children.push(first);
  });
  assert.equal(moved, '#+TITLE: Demo\n* Last\nBody\n** First\n:PROPERTIES:\n:ID: first\n:END:\n*** Child\nnotes\n# Local Variables:\n# End:');
  const changed = edit(source, (first, doc) => {
    doc.sections.pop();
    first.children.push(section('Added', {status:'TODO', body:{type:'doc',content:[paragraph('Entered')]}}));
  });
  assert.equal(changed, source.replace('* Last\nBody', '** TODO Added\nEntered'));
});

test('session IDs can be retained across sequential inserts, reorders and edits', () => {
  const source = '* A\nbefore\n* B\nother\n';
  const doc = parse(source), edited = structuredClone(doc);
  edited.sections.unshift(section('New'));
  const first = patchNativeOrg(source, doc, edited, options);
  assert.equal(first, '* New\n' + source);
  const next = structuredClone(edited);
  next.sections[1].title = 'Changed';
  assert.equal(patchNativeOrg(first, edited, next, options), first.replace('* A','* Changed'));
});

test('changed words on either side of a link keep its exact native syntax', () => {
  const source = '* Note\nSee [[file:./work.org][work]] on [2026-12-08] near =raw= here.';
  assert.equal(edit(source, task => {
    task.body.content[0].content[0].text = 'Read ';
    task.body.content[0].content.at(-1).text = ' now.';
  }), source.replace('See','Read').replace('here.', 'now.'));
  assert.equal(edit(source, task => { task.body.content[0].content[1].text = 'the plan'; }),
    source.replace('[work]', '[the plan]'));
});

test('moving a skipped level cannot silently turn a sibling into a nested heading', () => {
  const source = '*** First\n***** Grandchild\n* Second\n';
  const result = edit(source, (_,doc) => { doc.sections.reverse(); });
  assert.equal(result, '* Second\n* First\n*** Grandchild\n');
  assert.throws(() => edit('* A\n#+BEGIN_EXAMPLE\nunclosed', (_,doc) => {
    doc.sections.push(section('Would be absorbed into the block'));
  }), /source view/);
  const old = parse('* A\n* B'), next = structuredClone(old);
  next.sections[1].title = 'Change B';
  assert.throws(() => patchNativeOrg('* B\n* A', old, next, options), /outline has changed/);
});

test('heading-free files gain and lose real headings without inventing a Notes section', () => {
  const text = '#+TITLE: Inbox\n\nText';
  assert.deepEqual(parse(text).sections, []);
  assert.deepEqual(parse(text).body, intro('Text'));
  const added = edit(text, (_,doc) => { doc.sections.push(section('Agenda')); });
  assert.equal(added, text + '\n* Agenda');
  assert.equal(edit(added, (_, doc) => { doc.sections.pop(); }), text);
  assert.equal(edit('', (_,doc) => { doc.sections.push(section('Next')); }), '* Next');
  assert.equal(edit('* Plain', (_,doc) => { doc.title = 'Plans'; }), '#+TITLE: Plans\n* Plain');
});

test('introductory text stays above the outline through successive edits and reordering', () => {
  const source = '#+TITLE: mytitle\n\nI can write here.\n\n* First section\n** Subsection\n* Second section\n';
  const doc = parse(source);
  assert.deepEqual(doc.body, intro('I can write here.'));
  assert.deepEqual(doc.sections.map(s => s.title), ['First section', 'Second section']);
  const changed = structuredClone(doc);
  changed.body = intro('My introduction.', 'More detail.');
  const first = patchNativeOrg(source, doc, changed, options);
  assert.equal(first, source.replace('I can write here.', 'My introduction.\nMore detail.'));
  assert.deepEqual(parse(first), changed);
  const next = structuredClone(changed);
  next.sections.reverse();
  next.body.content[1].content[0].text = 'Further detail.';
  assert.equal(patchNativeOrg(first, changed, next, options),
    '#+TITLE: mytitle\n\nMy introduction.\nFurther detail.\n\n* Second section\n* First section\n** Subsection\n');
});

test('adding and clearing a preamble preserves heading IDs, metadata, BOM and footer', () => {
  const header = '\ufeff# -*- mode: org -*-\r\n#+title:  Plan  \r\n#+FILETAGS: :lab:\r\n# keep this\n\r\n';
  const rest = '* A\n** B\r\n* C\r\n# Local Variables:\n# End:';
  const before = parse(header + rest);
  assert.equal(before.body, undefined);
  const after = structuredClone(before);
  after.body = intro('An introduction.');
  const inserted = patchNativeOrg(header + rest, before, after, options);
  assert.equal(inserted, header + 'An introduction.\r\n' + rest);
  assert.deepEqual(parse(inserted), after);
  assert.equal(patchNativeOrg(inserted, after, before, options), header + rest);
  assert.equal(edit(inserted, (_, doc) => {
    doc.body.content = [{type:'paragraph',attrs:{textAlign:'left'}}];
  }), header + rest);
});

test('document text supports links to later headings and preserves interleaved directives', () => {
  const source = '# -*- mode: org -*-\nRead [[#place][this]].\n:PROPERTIES:\n:ID: doc\n:END:\n' +
    '#+OPTIONS: toc:nil\n- [ ] Read it\n\n* Destination\n:PROPERTIES:\n:CUSTOM_ID: place\n:END:\n';
  const result = edit(source, (section, doc) => {
    const [note, list] = doc.body.content;
    assert.equal(linkedTarget(note.content[1].marks[0].attrs.href).sectionId, section.id);
    list.content[0].attrs.checked = true;
    doc.body.content.unshift(paragraph('Another line.'));
    doc.title = 'Document';
  });
  assert.equal(result, source.replace('\nRead', '\n#+TITLE: Document\nAnother line.\nRead').replace('[ ]', '[X]'));
});

test('clearing the preamble cannot silently remove protected Org content', () => {
  for (const source of ['#+BEGIN_SRC js\nx\n#+END_SRC\n* Next', '| 1 |\n#+TBLFM: $1=2\n* Next']) {
    assert.throws(() => edit(source, (_,doc) => { delete doc.body; }), /source view/);
  }
});

test('autosaving a partial Org marker in the introduction does not create a heading or hide text', () => {
  for (const text of ['*', '**', '* Heading', '#', '#+TITLE: accidental']) {
    const source = '* Real heading\n';
    const result = edit(source, (_, doc) => { doc.body = intro(text); });
    assert.equal(result, ',' + text + '\n' + source);
    assert.deepEqual(parse(result).sections, parse(source).sections);
  }
});

test('unseen metadata and unclosed source blocks cannot be overwritten by a visual edit', () => {
  const source = '#+TITLE: ' + 'a'.repeat(360) + '\n* TODO ' + 'b'.repeat(600) + ' :' + 'x'.repeat(130) + ':\n';
  assert.equal(edit(source, task => { task.status = 'DONE'; }), source.replace('TODO','DONE'));
  assert.throws(() => edit(source, task => { task.title = 'Short'; }), /source view/);
  assert.throws(() => edit(source, task => { task.tags = []; }), /source view/);
  assert.throws(() => edit(source, (_,doc) => { doc.title = 'Other'; }), /source view/);
  assert.throws(() => edit('* A\n#+begin_src js\nx', task => {
    task.body.content.push(paragraph('Not source code'));
  }), /source view/);
});

test('adjacent custom workflows choose their own terminal states', () => {
  const source = '#+TODO: IDEA(i) | FILED(f)\n#+TYP_TODO: OPEN(o) | FIXED(f)\n* OPEN Bug\n';
  assert.equal(edit(source, task => { task.status = 'DONE'; }), source.replace('* OPEN', '* FIXED'));
  assert.throws(() => edit(source, task => { task.status = 'CANCELLED'; }), /workflow/);
  assert.equal(edit(source, task => { task.title = 'New'; }), source.replace('Bug', 'New'));
});

test('retains raw repeaters, warnings and times, refuses unsafe changes with an actionable error', () => {
  const source = '* TODO Track\nSCHEDULED: <2026-12-01 Tue 11:00 ++1m -2d>\n:PROPERTIES:\n:ID: job\n:END:\n';
  assert.deepEqual(parse(source).sections[0].repeat, {every:1,unit:'month',from:'schedule'});
  assert.equal(edit(source, task => { task.scheduled = '2026-12-02'; }), source.replace('01 Tue', '02 Wed'));
  assert.equal(edit(source, task => { task.repeat.every = 2; }), source.replace('++1m', '++2m'));
  const before = parse(source), next = structuredClone(before);
  next.sections[0].status = 'DONE';
  completionDates(next, before, '2026-12-09');
  assert.throws(() => patchNativeOrg(source, before, next, options), /source view/);
  for (const change of [
    task => { task.title = 'Heading\n* Inject'; },
    task => { task.body.content[2].content[0].text = 'replacement'; },
    task => { task.body.content[0].attrs = {textAlign:'right'}; },
    task => { task.body.content.pop(); },
    task => { task.title = 'Local Variables:'; }
  ]) assert.throws(() => edit(sample, change), error => error.status === 400 && /source view/.test(error.message));
});
