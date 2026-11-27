import dedent from 'dedent';
import {
  describe,
  expect,
  it
} from 'vitest';

import type {
  EditablePropertyLine,
  LineSource,
  PropertyLineEditResult
} from './property-line.ts';

import {
  buildPropertyLineEdit,
  findFrontmatterEndLine,
  formatKey,
  formatString,
  parseYamlMapping,
  readPropertyLine
} from './property-line.ts';

interface EditParams {
  readonly key?: string;
  readonly lineIndex: number;
  readonly text: string;
  readonly typeName?: null | string;
  readonly value?: string;
}

function applyEdit(params: EditParams): string {
  const result = edit(params);
  if (result.kind !== 'write') {
    throw new Error(`Expected a write, got ${JSON.stringify(result)}`);
  }

  const lines = params.text.split('\n');
  lines[params.lineIndex] = result.line;
  return lines.join('\n');
}

function createLineSource(text: string): LineSource {
  const lines = text.split('\n');
  return {
    getLine: (line: number): string => lines[line] ?? '',
    lineCount: (): number => lines.length
  };
}

function edit(params: EditParams): PropertyLineEditResult {
  const propertyLine = readEditable(params.text, params.lineIndex);
  return buildPropertyLineEdit({
    newKey: params.key ?? propertyLine.key,
    newValueText: params.value ?? propertyLine.valueText,
    propertyLine,
    typeName: params.typeName ?? null
  });
}

function readEditable(text: string, lineIndex: number): EditablePropertyLine {
  const propertyLine = readPropertyLine(createLineSource(text), lineIndex);
  if (propertyLine?.kind !== 'editable') {
    throw new Error(`Expected an editable line, got ${JSON.stringify(propertyLine)}`);
  }

  return propertyLine;
}

describe('findFrontmatterEndLine', () => {
  it('should find the closing delimiter', () => {
    expect(findFrontmatterEndLine(createLineSource('---\na: 1\n---\nbody'))).toBe(2);
  });

  it('should accept ... as the closing delimiter', () => {
    expect(findFrontmatterEndLine(createLineSource('---\na: 1\n...\n'))).toBe(2);
  });

  it('should return null without an opening delimiter', () => {
    expect(findFrontmatterEndLine(createLineSource('a: 1\n---'))).toBeNull();
  });

  it('should return null for an unclosed block', () => {
    expect(findFrontmatterEndLine(createLineSource('---\na: 1'))).toBeNull();
  });

  it('should return null for an empty document', () => {
    expect(findFrontmatterEndLine({ getLine: () => '', lineCount: () => 0 })).toBeNull();
  });
});

describe('readPropertyLine', () => {
  const text = '---\ntitle: Hello world\n# a comment\n  indented: 1\ntags:\n  - a\n---\ntitle: body';

  it('should read a scalar line', () => {
    expect(readEditable(text, 1)).toMatchObject({
      comment: '',
      key: 'title',
      keyText: 'title',
      separator: ' ',
      shape: 'scalar',
      value: 'Hello world',
      valueRaw: 'Hello world',
      valueText: 'Hello world'
    });
  });

  it('should return null outside the frontmatter', () => {
    const lineSource = createLineSource(text);
    expect(readPropertyLine(lineSource, 0)).toBeNull();
    expect(readPropertyLine(lineSource, 6)).toBeNull();
    expect(readPropertyLine(lineSource, 7)).toBeNull();
  });

  it('should return null for a comment line or an indented line', () => {
    const lineSource = createLineSource(text);
    expect(readPropertyLine(lineSource, 2)).toBeNull();
    expect(readPropertyLine(lineSource, 3)).toBeNull();
    expect(readPropertyLine(lineSource, 5)).toBeNull();
  });

  it('should return null for a line that is not a mapping', () => {
    expect(readPropertyLine(createLineSource('---\njust text\n---'), 1)).toBeNull();
    expect(readPropertyLine(createLineSource('---\n\n---'), 1)).toBeNull();
    expect(readPropertyLine(createLineSource('---\na: [unclosed\n---'), 1)).toBeNull();
    expect(readPropertyLine(createLineSource('---\n{a: 1, b: 2}\n---'), 1)).toBeNull();
  });

  it('should report a block list as unsupported', () => {
    expect(readPropertyLine(createLineSource(text), 4)).toEqual({ key: 'tags', kind: 'unsupported' });
  });

  it('should report a block list at the same indent as unsupported', () => {
    expect(readPropertyLine(createLineSource('---\ntags:\n- a\n---'), 1)).toEqual({ key: 'tags', kind: 'unsupported' });
  });

  it('should report a flow map, a block scalar and a multi-line string as unsupported', () => {
    expect(readPropertyLine(createLineSource('---\nbook: {a: 1}\n---'), 1)?.kind).toBe('unsupported');
    expect(readPropertyLine(createLineSource('---\nnote: |\n  text\n---'), 1)?.kind).toBe('unsupported');
    expect(readPropertyLine(createLineSource('---\nnote: >-\n---'), 1)?.kind).toBe('unsupported');
    expect(readPropertyLine(createLineSource('---\nnote: "a\\nb"\n---'), 1)?.kind).toBe('unsupported');
  });

  it('should read a flow list in its flow form', () => {
    expect(readEditable('---\ntags: [a, b]\n---', 1)).toMatchObject({ shape: 'flowList', value: ['a', 'b'], valueText: '[a, b]' });
  });

  it('should strip quotes from a string', () => {
    expect(readEditable('---\nlink: "[[Note]]"\n---', 1)).toMatchObject({ value: '[[Note]]', valueRaw: '"[[Note]]"', valueText: '[[Note]]' });
  });

  it('should keep a trailing comment apart from the value', () => {
    expect(readEditable('---\ntitle: a #b # c\n---', 1)).toMatchObject({ comment: ' #b # c', valueRaw: 'a', valueText: 'a' });
    expect(readEditable('---\ntitle: "a #b"  # c\n---', 1)).toMatchObject({ comment: '  # c', valueText: 'a #b' });
  });

  it('should read an empty value as empty text', () => {
    expect(readEditable('---\ntitle:\n---', 1)).toMatchObject({ comment: '', separator: '', value: null, valueText: '' });
    expect(readEditable('---\ntitle: # c\n---', 1)).toMatchObject({ comment: '# c', value: null, valueText: '' });
    expect(readEditable('---\ntitle: ~\n---', 1)).toMatchObject({ value: null, valueText: '' });
  });

  it('should read a number and a boolean as written', () => {
    expect(readEditable('---\nn: 1.50\n---', 1)).toMatchObject({ value: 1.5, valueText: '1.50' });
    expect(readEditable('---\nb: true\n---', 1)).toMatchObject({ value: true, valueText: 'true' });
  });

  it('should read quoted keys and keys holding a colon', () => {
    expect(readEditable('---\n"my key": 1\n---', 1)).toMatchObject({ key: 'my key', keyText: '"my key"' });
    expect(readEditable('---\n\'it\'\'s\': 1\n---', 1)).toMatchObject({ key: 'it\'s', keyText: '\'it\'\'s\'' });
    expect(readEditable('---\na:b: c\n---', 1)).toMatchObject({ key: 'a:b', value: 'c' });
  });
});

describe('parseYamlMapping', () => {
  it('should read a mapping', () => {
    expect(parseYamlMapping('a: 1')).toEqual({ a: 1 });
  });

  it.each(['- a', 'text', '', 'a: [unclosed'])('should return null for %j', (yaml) => {
    expect(parseYamlMapping(yaml)).toBeNull();
  });
});

describe('formatString', () => {
  it('should leave plain text unquoted', () => {
    expect(formatString('Hello world')).toBe('Hello world');
    expect(formatString('a, b')).toBe('a, b');
  });

  it.each([
    'a: b',
    'a #b',
    '[[Note]]',
    'see [[Note]]',
    '[a',
    '{a',
    '*a',
    '&a',
    '!a',
    '|a',
    '>a',
    '\'a',
    '"a',
    '%a',
    '@a',
    '`a',
    '#a',
    '- a',
    '123',
    'true',
    'null',
    '~',
    ' padded',
    'ends:'
  ])('should quote %j', (text) => {
    const formatted = formatString(text);
    expect(formatted).toBe(JSON.stringify(text));
  });
});

describe('formatKey', () => {
  it('should leave a plain key unquoted', () => {
    expect(formatKey('title')).toBe('title');
    expect(formatKey('my key')).toBe('my key');
  });

  it('should quote a key YAML would read differently', () => {
    expect(formatKey('a:b')).toBe('"a:b"');
    expect(formatKey('#tag')).toBe('"#tag"');
    expect(formatKey('[[a]]')).toBe('"[[a]]"');
    expect(formatKey('a\nb')).toBe('"a\\nb"');
  });
});

describe('buildPropertyLineEdit', () => {
  const text = dedent`
    ---
    # leading comment
    title: Old title  # keep me
    count: 3
    done: false
    tags: [a, b]
    nested:
      inner:   spaced   # inner comment
    Author: Someone
    ---
    body
  `;

  it('should rewrite only the edited line, keeping every other byte', () => {
    const result = applyEdit({ lineIndex: 2, text, value: 'New title' });
    const expected = text.replace('title: Old title  # keep me', 'title: New title  # keep me');
    expect(result).toBe(expected);
  });

  it('should report an unchanged edit', () => {
    expect(edit({ lineIndex: 2, text })).toEqual({ kind: 'unchanged' });
  });

  it('should quote a value that YAML needs quoted', () => {
    expect(applyEdit({ lineIndex: 2, text, value: '[[Note]]' })).toContain('title: "[[Note]]"  # keep me');
    expect(applyEdit({ lineIndex: 2, text, value: 'a: b' })).toContain('title: "a: b"');
    expect(applyEdit({ lineIndex: 2, text, value: '42' })).toContain('title: "42"');
  });

  it('should keep a number a number in an untyped key', () => {
    expect(applyEdit({ lineIndex: 3, text, value: '4' })).toContain('\ncount: 4\n');
    expect(applyEdit({ lineIndex: 3, text, value: 'four' })).toContain('\ncount: four\n');
  });

  it('should keep a boolean a boolean in an untyped key', () => {
    expect(applyEdit({ lineIndex: 4, text, value: 'true' })).toContain('\ndone: true\n');
  });

  it('should write a flow list in its flow form', () => {
    expect(applyEdit({ lineIndex: 5, text, value: '[a, b, c]' })).toContain('\ntags: [a, b, c]\n');
  });

  it('should refuse an invalid flow list', () => {
    expect(edit({ lineIndex: 5, text, value: '[a, b' })).toMatchObject({ kind: 'error' });
  });

  it('should write a flow list replaced by text as a string', () => {
    expect(applyEdit({ lineIndex: 5, text, value: 'plain' })).toContain('\ntags: plain\n');
  });

  it('should write an emptied value as an empty property', () => {
    expect(applyEdit({ lineIndex: 2, text, value: '' })).toContain('\ntitle:  # keep me\n');
    expect(applyEdit({ lineIndex: 1, text: '---\ntitle: ""\nother: 1\n---', value: ' ' })).toContain('\ntitle: ""\n');
  });

  it('should add a separator when the old value was empty', () => {
    expect(applyEdit({ lineIndex: 1, text: '---\ntitle:\n---', value: 'x' })).toBe('---\ntitle: x\n---');
  });

  it('should rename the key in place, keeping the value as written', () => {
    const result = applyEdit({ key: 'heading', lineIndex: 2, text });
    expect(result).toBe(text.replace('title: Old title', 'heading: Old title'));
  });

  it('should quote a renamed key when YAML needs it', () => {
    expect(applyEdit({ key: 'a: b', lineIndex: 3, text })).toContain('\n"a: b": 3\n');
  });

  it('should keep a quoted key as written when only the value changes', () => {
    expect(applyEdit({ lineIndex: 1, text: '---\n"my key": 1\n---', value: '2' })).toBe('---\n"my key": 2\n---');
  });

  it('should refuse a rename onto an existing key', () => {
    expect(edit({ key: 'count', lineIndex: 2, text })).toEqual({ error: 'The property "count" already exists in this note.', kind: 'error' });
  });

  it('should refuse a rename onto an existing key in another case', () => {
    expect(edit({ key: 'author', lineIndex: 2, text })).toEqual({ error: 'The property "Author" already exists in this note.', kind: 'error' });
  });

  it('should allow changing only the case of the key', () => {
    expect(applyEdit({ key: 'Title', lineIndex: 2, text })).toContain('\nTitle: Old title');
  });

  it('should refuse an empty key', () => {
    expect(edit({ key: '  ', lineIndex: 2, text })).toMatchObject({ kind: 'error' });
  });

  it('should refuse to edit an invalid block', () => {
    expect(edit({ lineIndex: 1, text: '---\ntitle: a\nbad: [unclosed\n---', value: 'b' })).toMatchObject({ kind: 'error' });
  });

  it('should refuse a value that would break the block', () => {
    expect(edit({ lineIndex: 1, text: '---\ntitle: a\nother: 1\n---', value: '[x' })).toMatchObject({ kind: 'write' });
    expect(edit({ lineIndex: 5, text, value: '[x], y: [z]' })).toMatchObject({ kind: 'error' });
  });

  it('should refuse an edit that changes another key through an anchor', () => {
    expect(edit({ lineIndex: 1, text: '---\ntitle: &ref a\nother: *ref\n---', value: 'b' })).toMatchObject({ kind: 'error' });
  });

  describe('typed keys', () => {
    it('should check a number', () => {
      expect(applyEdit({ lineIndex: 2, text, typeName: 'number', value: '1.50' })).toContain('title: 1.50  # keep me');
      expect(applyEdit({ lineIndex: 2, text, typeName: 'number', value: ' 7 ' })).toContain('title: 7  # keep me');
      expect(applyEdit({ lineIndex: 2, text, typeName: 'number', value: '0b101' })).toContain('title: 5  # keep me');
      expect(edit({ lineIndex: 2, text, typeName: 'number', value: 'abc' })).toMatchObject({ kind: 'error' });
    });

    it('should check a checkbox', () => {
      expect(applyEdit({ lineIndex: 2, text, typeName: 'checkbox', value: 'TRUE' })).toContain('title: true');
      expect(edit({ lineIndex: 2, text, typeName: 'checkbox', value: 'yes' })).toMatchObject({ kind: 'error' });
    });

    it('should check a date', () => {
      expect(applyEdit({ lineIndex: 2, text, typeName: 'date', value: '2026-11-27' })).toMatch(/title: "?2026-11-27"? {2}# keep me/);
      expect(edit({ lineIndex: 2, text, typeName: 'date', value: '27.11.2026' })).toMatchObject({ kind: 'error' });
    });

    it('should check a date and time', () => {
      expect(applyEdit({ lineIndex: 2, text, typeName: 'datetime', value: '2026-11-27T10:30' })).toMatch(/title: "?2026-11-27T10:30"?/);
      expect(edit({ lineIndex: 2, text, typeName: 'datetime', value: '2026-11-27' })).toMatchObject({ kind: 'error' });
    });

    it('should treat a text type as a string', () => {
      expect(applyEdit({ lineIndex: 3, text, typeName: 'text', value: '5' })).toContain('\ncount: "5"\n');
    });
  });
});
