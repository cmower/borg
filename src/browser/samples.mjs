import {newDocument, section} from '../../lib/model.mjs';
import {localDay, shiftDay} from '../../lib/calendar.mjs';
import {documentHref} from '../../lib/links.mjs';
import {procurementTemplate} from '../../lib/templates.mjs';

const text = (value, ...marks) => ({type:'text', text:value, marks});
const paragraph = (...content) => ({type:'paragraph', content:content.map(item => typeof item === 'string' ? text(item) : item)});
const body = (...content) => ({type:'doc', content});
const checklist = (...items) => ({
  type:'taskList',
  content:items.map(([checked, value]) => ({type:'taskItem', attrs:{checked}, content:[paragraph(value)]})),
});

// Fictional examples only. The agenda stays useful whenever the demo is opened.
export function sampleLibrary(today = localDay()) {
  const day = offset => shiftDay(today, offset);
  const task = (title, offset, tag, extra={}) => section(title, {
    status:'TODO', deadline:day(offset), tags:[tag], ...extra,
  });
  const done = (title, offset, tag) => section(title, {
    status:'DONE', completedOn:day(offset), tags:[tag], collapsed:true,
  });
  const doc = (title, ...sections) => ({...newDocument(title), sections});

  const poll = section('Soup or sandwiches?', {
    body:body(paragraph('Soup received 2,048 votes. Sandwiches received 2,048 votes. The deciding vote belongs to the toaster.')),
    children:[section('Dietary requirements', {body:body(paragraph('Two gluten-free rolls, one oil change and a plug socket by the window.'))})],
  });
  const documents = {
    'lunch.borg':doc('A collective lunch',
      section('The plan', {body:body(paragraph('We share a single mind. Somehow the ', text('lunch poll', {type:'link', attrs:{href:documentHref('poll.borg', poll.id)}}), ' is still tied.'))}),
      task('Book a table for 4,096', 0, 'social', {priority:'A', body:body(paragraph('The café asked if we could come as one. Technically, yes.'))}),
      task('Pack the essentials', 2, 'social', {
        body:body(checklist([true,'Sugar cubes'], [false,'One fork per drone'], [false,'A very long extension lead'])),
        children:[section('Seating plan', {collapsed:true, body:body(paragraph('Put the telepaths at opposite ends. They’ll manage.'))})],
      }),
      done('Synchronise lunch breaks', 0, 'social'),
    ),
    'poll.borg':doc('Lunch poll', poll, section('A third option', {body:body(paragraph('Dip the sandwich in the soup. Send this idea straight to research.'))}),
      done('Ask the toaster', -1, 'social')),
    'cube.borg':doc('Cube maintenance',
      section('A note on parking', {body:body(paragraph('The cube fits in the hangar. The hangar door is another matter.'))}),
      task('Water the only plant', 1, 'habitat', {repeat:{every:2,unit:'day',from:'completion'}}),
      task('Label all six walls', 4, 'habitat', {priority:'B',body:body(paragraph('Start with the floor, once gravity is back on.'))}),
      done('Find the squeaky corner', -3, 'habitat')),
    'training.borg':doc('Resistance training',
      section('Warm-up', {body:body(checklist([true,'Stretch both arms'], [false,'Check whose arms they are']))}),
      task('Try the resistance bands', 3, 'fitness', {body:body(paragraph('A little resistance is excellent for the shoulders.'))}),
      done('Recharge after the warm-up', -2, 'fitness')),
    'research.borg':doc('Research log',
      task('Test the square wheels', 5, 'research', {body:body(paragraph('The design committee loves the shape. The suspension team has concerns.'))}),
      section('Room for one more?', {body:body(paragraph('If we double the length of each side, we get eight times the storage. Or one more sofa.'),
        {type:'equation',attrs:{latex:'V = (2a)^3 = 8a^3'}})}),
      done('Assimilate the instruction manual', -1, 'research'), done('Invent the square wheel', -4, 'research')),
    'minutes.borg':{...doc('Last meeting', done('Agree to fewer meetings', -6, 'social')), archived:true},
  };
  const workspace = {order:Object.keys(documents), pinned:['lunch.borg'], templates:[procurementTemplate()]};
  return {documents, workspace};
}
