import test from 'node:test';
import assert from 'node:assert/strict';
import {getSchema} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {Table, TableRow} from '@tiptap/extension-table';
import {EditorState, TextSelection} from '@tiptap/pm/state';
import {addColumnAfter, addColumnBefore, addRowAfter, addRowBefore, deleteColumn, deleteRow} from '@tiptap/pm/tables';
import {BorgTableCell, BorgTableHeader} from '../src/table-cells.mjs';
import {parseNativeOrg, patchNativeOrg} from '../lib/native-org.mjs';
import {validateDocument} from '../lib/model.mjs';

const options = {id:'project/notes.org'};
const parse = source => validateDocument(parseNativeOrg(source,options).document);
const body = doc => doc.body ?? doc.sections[0].body;
const table = doc => body(doc).content.find(node => node.type === 'table');
const cells = node => node.content.map(row => row.content.map(cell => cell.content[0].content?.map(n => n.text).join('') || ''));
const paragraph = text => ({type:'paragraph',...(text ? {content:[{type:'text',text}]} : {})});
const patch = (source, fn) => {
  const old = parse(source), changed = structuredClone(old);
  fn(table(changed),body(changed));
  return patchNativeOrg(source,old,validateDocument(changed),options);
};
const sample = [
  '\uFEFF#+title: Results', '* Tasks', ':PROPERTIES:', ':CUSTOM_ID: project', ':END:',
  'Intro', '  #+name: plan', '  #+caption:   The plan  ', '  #+attr_html: :class figures',
  '  | Name   | Cost |', '  |--------+------|', '  | One    |    2 |', '  | Two    |   22 |',
  '  |--------+------|', '  | Total  |   24 |', '  #+TBLFM: @>$2=vsum(@I..@II)',
  '  #+tblfm: $2=$1', '', 'After', '** Notes'
].join('\r\n').replace('One    |    2 |\r\n','One    |    2 |\n');

test('change a cell beside native captions, properties, separator rules, and multiple formula directives', () => {
  const doc = parse(sample);
  assert.equal(table(doc).attrs.caption,'The plan');
  assert.deepEqual(cells(table(doc)), [['Name','Cost'],['One','2'],['Two','22'],['Total','24']]);
  assert.equal(patch(sample, t => { t.content[1].content[1].content = [paragraph('7')]; }),
    sample.replace('    2 |','    7 |'));
  assert.equal(patch(sample, t => { t.attrs.caption = 'Updated'; }),
    sample.replace('The plan','Updated'));
  assert.equal(patch(sample, t => { t.attrs.caption = ''; }),
    sample.replace('  #+caption:   The plan  \r\n',''));
  assert.equal(patch(sample, (_,doc) => { doc.content.splice(1,0,paragraph('Before')); }),
    sample.replace('  #+name:', 'Before\r\n  #+name:'));
  assert.equal(patch(sample, (_,doc) => { doc.content.splice(2,0,paragraph('After formulas')); }),
    sample.replace('After\r\n** Notes', 'After formulas\r\nAfter\r\n** Notes'));
});

test('preserve escaped pipes and links, encode new literal pipes, and keep blank rows as data', () => {
  const source = '* Links\n| A | B | C |\n|---+---+---|\n| a\\vert{}b | c\\|d | [[file:./task.org][task]] |\n|  |  |  |\n|   | - | x |';
  const original = table(parse(source));
  assert.deepEqual(cells(original),[['A','B','C'],['a|b','c|d','task'],['','',''],['','-','x']]);
  assert.equal(original.content[1].content[2].content[0].content[0].marks[0].attrs.href,'/#document=project%2Ftask.org');
  const updated = patch(source, t => {
    t.content[1].content[1].content = [paragraph('c|d!')];
    t.content[1].content[2].content[0].content[0].text = 'read task';
    t.content[2].content[0].content = [paragraph('left|right')];
  });
  assert.equal(updated, source.replace('c\\|d','c\\|d!').replace('[task]', '[read task]').replace('|  |  |  |','| left\\vert{}right |  |  |'));
  assert.equal(cells(table(parse(updated)))[2][0], 'left|right');
});

test('ragged rows, missing trailing pipes and leading and trailing rules survive ordinary edits', () => {
  const source = '* X\n  |----+----+----|\n  | a | b | c |  \n  |----+----+----|\n  |  1|2\n  |short|\n  |---+---+---|';
  assert.equal(patch(source, t => { t.content[1].content[1].content = [paragraph('12')]; }),
    source.replace('|2\n', '|12\n'));
  assert.equal(patch(source, t => { t.content[2].content[2].content = [paragraph('new')]; }),
    source.replace('|short|','|short|  | new |'));
});

test('compact cells preserve trailing backslashes, literal vertical bars and emptied last columns', () => {
  const source = '* Test\n|A|B|\n|---+---|\n|foo|a\\vert|\n|c|last';
  const result = patch(source, t => {
    t.content[1].content[0].content = [paragraph('path\\')];
    t.content[1].content[1].content = [paragraph('a|b')];
    t.content[2].content[1].content = [paragraph('')];
  });
  assert.equal(result,'* Test\n|A|B|\n|---+---|\n|path\\ |a\\vert{}b|\n|c||');
  assert.deepEqual(cells(table(parse(result))),[['A','B'],['path\\','a|b'],['c','']]);
});

// Exercise actual ProseMirror table commands, including the attributes Tiptap
// adds to cells and the trailing cursor paragraph it appends after the table.
const NativeTable = Table.extend({
  addAttributes() { return {...this.parent?.(),caption:{default:''},referenceId:{default:null}}; }
});
const schema = getSchema([StarterKit,NativeTable,TableRow,BorgTableCell,BorgTableHeader]);
function command(source, name, action) {
  return patch(source, (_,node) => {
    const doc = schema.nodeFromJSON(node);
    let pos;
    doc.descendants((cell,at) => { if (cell.type.name.startsWith('table') && cell.textContent === name) pos = at + 2; });
    assert.ok(pos);
    const selection = TextSelection.create(doc,pos), state = EditorState.create({doc,selection});
    assert.ok(action(state,tr => {
      node.content = tr.doc.toJSON().content;
      if (node.content.at(-1).type === 'table') node.content.push({type:'paragraph',attrs:{textAlign:'left'}});
    }));
  });
}

test('ProseMirror inserts and removes rows and columns without reformatting retained source', () => {
  assert.equal(command(sample,'One',(state,dispatch) => {
    dispatch(state.tr.insertText('Row '));
    return true;
  }),sample.replace('One    |','Row One    |'));
  const inserted = command(sample,'Two',addRowBefore);
  assert.equal(inserted,sample.replace('  | Two','  |  |  |\r\n  | Two'));
  assert.deepEqual(cells(table(parse(inserted)))[2],['','']);
  assert.equal(command(sample,'Two',deleteRow),sample.replace('  | Two    |   22 |\r\n',''));
  const appended = command(sample,'Total',addRowAfter);
  assert.equal(appended,sample.replace('  #+TBLFM:', '  |  |  |\r\n  #+TBLFM:'));
  assert.equal(command(sample,'Two',addColumnAfter),
    sample.replaceAll('--------+------','--------+---+------').replace(/^(  \|[^|\n]+\|)(?=[^|\n]+\|)/gm,'$1  |'));
  assert.equal(command(sample,'One',deleteColumn),
    sample.replaceAll('--------+------','------').replace(/^(  \|)[^|\n]+\|(?=[^|\n]+\|)/gm,'$1'));
  assert.equal(command(sample,'Name',addColumnBefore),
    sample.replaceAll('--------+------','---+--------+------').replace(/^  \| /gm,'  |  | '));
});

test('autosaving text inserted before an edited table keeps its original caption, spacing and formula', () => {
  const source = '* T\n#+CAPTION: Plan\n| A | B |\n|---+---|\n| 1 |   2 |\n#+TBLFM: $1=$2\n';
  const first = patch(source, (t,node) => {
    node.content.unshift(paragraph('Before'));
    node.content.push(paragraph(''));
    t.content[1].content[0].content = [paragraph('edited')];
  });
  assert.equal(first,source.replace('#+CAPTION','Before\n#+CAPTION').replace('| 1 |','| edited |'));
  assert.equal(patch(first,(t,node) => {
    node.content.shift();
    t.content[1].content[0].content = [paragraph('1')];
  }),source);
});

test('sequential autosaves after a row and column change preserve every unrelated cell', () => {
  const source = '* T\n| Key  | Description |\n|------+-------------|\n| Old  | x\\|y        |\n#+TBLFM: $2=2\n';
  let before = parse(source), text = source;
  for (const label of ['A','AA','AAA']) {
    const next = structuredClone(before), t = table(next);
    if (label === 'A') {
      const blank = {type:'tableCell',content:[paragraph('')]};
      t.content[0].content.splice(1,0,{...blank,type:'tableHeader'});
      t.content[1].content.splice(1,0,blank);
      t.content.splice(1,0,{type:'tableRow',content:[blank,blank,blank].map(cell => structuredClone(cell))});
      body(next).content.push({type:'paragraph', attrs:{textAlign:'left'}});
    }
    t.content[1].content[1].content = [paragraph(label)];
    text = patchNativeOrg(text,before,next,options);
    assert.equal(text, '* T\n| Key  |  | Description |\n|------+---+-------------|\n|  | ' + label + ' |  |\n| Old  |  | x\\|y        |\n#+TBLFM: $2=2\n');
    before = next;
  }
});

test('caption, header and table insertion work in heading-free documents and plain table deletion is safe', () => {
  const source = '#+TITLE: Report\n#+CAPTION: Potatoes\n| A | B |\n|---+---|\n| 1 | 2 |\n';
  const t = table(parse(source));
  assert.equal(t.attrs.caption,'Potatoes');
  assert.equal(patch(source, value => { value.attrs.caption = 'Apples'; }), source.replace('Potatoes','Apples'));
  const created = patch('* New\n', (_,doc) => { doc.content = [t,paragraph('')]; });
  assert.equal(created,'* New\n' + source.slice(source.indexOf('#+CAPTION')));
  assert.equal(patch(created, (_,doc) => { doc.content = []; }), '* New\n');
  const duplicate = patch(created, (value,doc) => {
    const another = structuredClone(value);
    another.attrs.caption = '';
    doc.content.push(another);
  });
  assert.equal(body(parse(duplicate)).content.filter(node => node.type === 'table').length,2);
});

test('refuse changes that discard formulas, cell structure or unsupported formatting', () => {
  for (const change of [
    (_,doc) => { doc.content.splice(1,1); },
    t => { t.content[0].content[0].attrs = {backgroundColor:'#aaa'}; },
    t => { t.content[0].content[0].attrs = {colspan:2}; },
    t => { t.content[1].content[0].content.push(paragraph('new line')); },
    t => { t.attrs.caption = 'bad\n* heading'; }
  ]) assert.throws(() => patch(sample, change),/source view/);
});
