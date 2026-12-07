// Single-dollar math, shared by the typing and paste rules. Escaped dollars,
// display delimiters, line breaks, and ordinary currency stay literal.
export function inlineMathMatches(text) {
  const matches = [];
  let opening = -1, slashes = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i], escaped = slashes % 2 === 1;
    slashes = char === '\\' ? slashes + 1 : 0;
    if (char === '\n' || char === '\r') { opening = -1; continue; }
    if (char !== '$' || escaped) continue;
    if (text[i - 1] === '$' || text[i + 1] === '$') { opening = -1; continue; }
    if (opening >= 0 && i > opening + 1 && !/\s/.test(text[i - 1]) && !/\d/.test(text[i + 1] || '')) {
      const latex = text.slice(opening + 1, i);
      if (latex.length <= 20000) matches.push({ index: opening, text: text.slice(opening, i + 1), data: { latex } });
      opening = -1;
    } else {
      opening = text[i + 1] && !/\s/.test(text[i + 1]) ? i : -1;
    }
  }
  return matches;
}

export function inlineMathAtEnd(text) {
  const match = inlineMathMatches(text).at(-1);
  return match && match.index + match.text.length === text.length ? match : null;
}
