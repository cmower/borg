// Emacs scans for file variables even inside examples, comments and source blocks.
export function guardLocalVariables(text) {
  return text.replace(/local(?=[ \t]+variables[ \t]*:)|-(?=\*-)/gi, '$&\u200b');
}

export function orgTimestamp(value) {
  const day = value.slice(0, 10);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(day + 'T12:00:00Z').getUTCDay()];
  return '[' + day + ' ' + weekday + value.slice(10) + ']';
}

const normalize = text => String(text ?? '').replace(/\r\n?|\u2028|\u2029/g, '\n');
const singleLine = text => normalize(text).replace(/\n/g, ' ').trim();

// Protect literal text before adding our own Org syntax. Use a comma for
// structural lines, and a zero-width space inside pasted markup.
export function literal(text) {
  return normalize(text).replace(/\[(?=\[)|\{(?=\{\{)|<(?=<)|\b(?:src|call)(?=_[\w.+-]+[\[({])|\b(?:CLOSED|DEADLINE|SCHEDULED)(?=:)/gi, '$&\u200b');
}
function prose(text) {
  return text.replace(/^([ \t]*)(?=\*+(?:[ \t]|$)|#(?:\+|[ \t]|$)|:(?:[\w@#%.-]+:|[ \t]|$)|\||-{5,}|(?:[-+]|\d+[.)])[ \t])/gm, '$1,');
}

const markers = { bold:'*', italic:'/', strike:'+', underline:'_', code:'~' };
function emphasize(text, marker) {
  const value = text.trim();
  if (!value) return text;
  if (marker === '~' && value.includes('~')) marker = '=';
  return text.replace(value, () => marker + value + marker);
}

function codeBlock(node) {
  const language = node.attrs?.language;
  const source = typeof language === 'string' && /^[\w.+-]{1,64}$/.test(language) && language !== 'plaintext';
  const kind = source ? 'SRC' : 'EXAMPLE';
  // Org removes one leading comma when reading escaped code. Also protect
  // lines that already have commas to preserve them on extraction.
  const code = normalize((node.content || []).map(child => child.type === 'hardBreak' ? '\n' : child.text).join(''))
    .replace(/^([ \t]*)(?=,*(?:\*|#\+))/gm, '$1,');
  return '#+BEGIN_' + kind + (source ? ' ' + language : '') + '\n' + code + '\n#+END_' + kind;
}

export function orgBody(body, {link = () => '', image = () => '', anchor = () => '', inlineMath} = {}) {
  function target(node) {
    const name = anchor(node);
    return name ? '<<' + name + '>>' : '';
  }

  function captioned(node, value) {
    const name = anchor(node), caption = singleLine(node.attrs?.caption);
    return (name ? '#+NAME: ' + name + '\n' : '') +
      (caption ? '#+CAPTION: ' + literal(caption) + '\n' : '') + value;
  }

  function inline(node) {
    const {type, attrs = {}, marks = []} = node;
    if (type === 'hardBreak') return '\\\\\n';
    let value;
    if (type === 'inlineEquation') value = target(node) + (inlineMath?.(node) ?? '\\(' + normalize(attrs.latex).replace(/\n/g, ' ') + '\\)');
    else if (type === 'timestamp' || type === 'dateHeading') value = target(node) + orgTimestamp(attrs.value);
    else value = literal(node.text);
    for (const mark of marks) {
      if (Object.hasOwn(markers, mark.type)) value = emphasize(value, markers[mark.type]);
    }
    const mark = marks.find(mark => mark.type === 'link');
    const destination = mark && link(mark.attrs?.href);
    if (!destination) return value;
    // Consecutive closing brackets would end the description early.
    const label = value.replace(/\](?=\]|$)/g, ']\u200b');
    return '[[' + destination + '][' + label + ']]';
  }

  // Highlight and colour changes can split a single piece of pasted Org
  // markup across text nodes. Escape those runs together.
  function richText(content = []) {
    let result = '', plain = '';
    for (const node of content) {
      if (node.type === 'text' && !node.marks?.some(mark => mark.type === 'link' || Object.hasOwn(markers, mark.type))) {
        plain += node.text;
      } else {
        result += literal(plain) + inline(node);
        plain = '';
      }
    }
    return result + literal(plain);
  }

  function list(node) {
    const start = Number.isSafeInteger(node.attrs?.start) && node.attrs.start >= 0 ? node.attrs.start : 1;
    return (node.content || []).map((item, index) => {
      const bullet = node.type === 'orderedList' ? (start + index) + '. ' : '- ';
      const check = item.type !== 'taskItem' ? '' : item.attrs.checked ? '[X] ' : item.attrs.partial ? '[-] ' : '[ ] ';
      const indent = ' '.repeat(bullet.length);
      const lines = (item.content || []).map(block).join('\n').replace(/\n(?=.)/g, '\n' + indent);
      return bullet + check + lines;
    }).join('\n');
  }

  function table(node) {
    // Org has no merged cells. Leave covered positions blank so values in
    // later rows still line up with the right headers.
    const occupiedUntil = [];
    const rows = node.content.map((row, index) => {
      const cells = [];
      for (const cell of row.content) {
        while (cells.length < 100 && occupiedUntil[cells.length] > index) cells.push('');
        const value = cell.content.map(child => child.type === 'paragraph' ? richText(child.content) : block(child)).join(' ');
        // Borg allows at most 100 columns. Bound expansion even on bad spans.
        const span = Math.max(1, Math.min(cell.attrs?.colspan || 1, 100 - cells.length));
        for (let i = 0; i < span; i++) {
          occupiedUntil[cells.length] = index + (cell.attrs?.rowspan || 1);
          cells.push(i ? '' : singleLine(value.replaceAll('\\\\\n', ' ')).replaceAll('|', '\\vert{}'));
        }
      }
      return cells;
    });
    const width = Math.max(...rows.map(row => row.length));
    const lines = rows.map(row => '| ' + row.concat(Array(width - row.length).fill('')).join(' | ') + ' |');
    if (node.content[0].content.every(cell => cell.type === 'tableHeader')) {
      lines.splice(1, 0, '|' + Array(width).fill('---').join('+') + '|');
    }
    return captioned(node, lines.join('\n'));
  }

  function block(node) {
    const {type, attrs = {}, content = []} = node;
    switch (type) {
      case 'doc': return content.map(block).filter(Boolean).join('\n\n');
      case 'paragraph': return prose(richText(content));
      case 'heading': return prose(emphasize(singleLine(richText(content)), '*'));
      case 'horizontalRule': return '-----';
      case 'bulletList': case 'orderedList': case 'taskList': return list(node);
      case 'blockquote': return '#+BEGIN_QUOTE\n' + content.map(block).join('\n\n') + '\n#+END_QUOTE';
      case 'codeBlock': return codeBlock(node);
      case 'table': return table(node);
      case 'equation': {
        const latex = normalize(attrs.latex).replace(/^([ \t]*)(?=\*+(?:[ \t]|$)|#\+|:[\w.-]+:)/gm, '$1,');
        return captioned(node, attrs.numbered === false ? '\\[\n' + latex + '\n\\]' :
          '\\begin{equation}\n' + latex + '\n\\end{equation}');
      }
      case 'image': {
        const path = image(attrs.src);
        return captioned(node, path ? '[[file:' + path + ']]' : '[Image: ' + literal(singleLine(attrs.alt) || 'unavailable') + ']');
      }
      default: return prose(inline(node));
    }
  }

  return guardLocalVariables(block(body)).trimEnd();
}
