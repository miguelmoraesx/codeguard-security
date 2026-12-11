export const SUPPORTED_LANGUAGES = Object.freeze(['javascript', 'python', 'php']);
export const EXTENSION_LANGUAGE = Object.freeze({
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'javascript',
  py: 'python',
  php: 'php'
});

const boundaries = {
  javascript: /['"`/]/g,
  python: /['"#]/g,
  php: /['"/#]/g
};

export function findLiteralEnd(line, start, delimiter) {
  let closing = line.indexOf(delimiter, start);
  while (closing !== -1) {
    let previous = closing - 1;
    while (previous >= start && line[previous] === '\\') previous--;
    if ((closing - previous - 1) % 2 === 0) return closing;
    closing = line.indexOf(delimiter, closing + 1);
  }
  return -1;
}

// Preserve source columns while excluding comments and literal bodies from syntax rules.
export function scanLine(line, language, state) {
  const slashComments = language !== 'python';
  const hashComments = language !== 'javascript';
  const boundary = boundaries[language];
  const literals = new Set();
  let text = '';
  let structural = '';
  let cursor = 0;
  let unmaskedStart = 0;
  let visibleStart = 0;
  let visibleEnd = line.length;

  function mask(start, end) {
    structural += line.slice(unmaskedStart, start) + ' '.repeat(end - start);
    unmaskedStart = end;
  }

  function skipQuote(delimiter, start) {
    const closing = findLiteralEnd(line, start, delimiter);
    cursor = closing === -1 ? line.length : closing + delimiter.length;
    state.quote = closing === -1 && (delimiter.length === 3 || delimiter === '`') ? delimiter : '';
  }

  if (state.quote) {
    const delimiter = state.quote;
    skipQuote(delimiter, 0);
    mask(0, cursor);
  }

  while (cursor < line.length) {
    if (!state.block) {
      // Native search jumps over ordinary text before the next comment/literal marker.
      boundary.lastIndex = cursor;
      const next = boundary.exec(line);
      if (!next) break;
      cursor = next.index;
    }
    if (state.block || (slashComments && line.startsWith('/*', cursor))) {
      const end = line.indexOf('*/', cursor + (state.block ? 0 : 2));
      state.block = end === -1;
      const resume = state.block ? line.length : end + 2;
      text += line.slice(visibleStart, cursor) + ' '.repeat(resume - cursor);
      visibleStart = resume;
      mask(cursor, resume);
      cursor = resume;
      continue;
    }

    const character = line[cursor];
    if ((slashComments && line.startsWith('//', cursor)) ||
        (hashComments && character === '#' && !(language === 'php' && line[cursor + 1] === '['))) {
      visibleEnd = cursor;
      mask(cursor, line.length);
      break;
    }

    if (character === '"' || character === "'" || (language === 'javascript' && character === '`')) {
      const start = cursor;
      const triple = language === 'python' ? character.repeat(3) : '';
      const delimiter = triple && line.startsWith(triple, cursor) ? triple : character;
      literals.add(start);
      skipQuote(delimiter, cursor + delimiter.length);
      mask(start, cursor);
    } else {
      cursor++;
    }
  }

  return {
    text: text + line.slice(visibleStart, visibleEnd),
    structural: structural + line.slice(unmaskedStart),
    literals
  };
}
