import {
  describe,
  expect,
  it
} from 'vitest';

import {
  countNestedKeys,
  getNestedKeySuggestions
} from './nested-key-suggestions.ts';

describe('getNestedKeySuggestions', () => {
  const counts = countNestedKeys([
    { book: { author: 'A', title: 'T', year: 2001 } },
    { book: { author: 'B', year: 2002 } },
    { book: { author: 'C' } },
    { author: 'top-level only', title: 'not nested' }
  ]);

  it('suggests the keys used at the same path, most used first', () => {
    expect(getNestedKeySuggestions({ counts, existingKeys: [], parentKeyPath: ['book'], query: '' })).toEqual([
      { count: 3, key: 'author' },
      { count: 2, key: 'year' },
      { count: 1, key: 'title' }
    ]);
  });

  it('leaves out the keys the object already has, whatever their case', () => {
    expect(getNestedKeySuggestions({ counts, existingKeys: ['Author'], parentKeyPath: ['book'], query: '' }).map((s) => s.key)).toEqual([
      'year',
      'title'
    ]);
  });

  it('matches the query anywhere in the key, prefix matches first', () => {
    const suggestions = countNestedKeys([
      { book: { coauthor: 1, isbn: 1 } },
      { book: { coauthor: 1 } },
      { book: { author: 1 } }
    ]);
    expect(getNestedKeySuggestions({ counts: suggestions, existingKeys: [], parentKeyPath: ['book'], query: 'AU' }).map((s) => s.key)).toEqual([
      'author',
      'coauthor'
    ]);
  });

  it('suggests nothing at the top level or at a path no note uses', () => {
    expect(getNestedKeySuggestions({ counts, existingKeys: [], parentKeyPath: [], query: '' })).toEqual([]);
    expect(getNestedKeySuggestions({ counts, existingKeys: [], parentKeyPath: ['movie'], query: '' })).toEqual([]);
  });

  it('matches the parent path case-insensitively', () => {
    expect(getNestedKeySuggestions({ counts, existingKeys: [], parentKeyPath: ['Book'], query: 'y' })).toEqual([{ count: 2, key: 'year' }]);
  });

  it('treats every list item as the same path', () => {
    const listCounts = countNestedKeys([
      { authors: [{ name: 'A', role: 'editor' }, { name: 'B' }] },
      { authors: [{ name: 'C' }] }
    ]);
    expect(getNestedKeySuggestions({ counts: listCounts, existingKeys: [], parentKeyPath: ['authors', 5], query: '' })).toEqual([
      { count: 3, key: 'name' },
      { count: 1, key: 'role' }
    ]);
  });

  it('descends into deeper objects and keeps a dotted key apart from a nested path', () => {
    const deepCounts = countNestedKeys([
      { a: { 'b': { c: 1 }, 'b.x': { d: 1 } } }
    ]);
    expect(getNestedKeySuggestions({ counts: deepCounts, existingKeys: [], parentKeyPath: ['a', 'b'], query: '' })).toEqual([
      { count: 1, key: 'c' }
    ]);
    expect(getNestedKeySuggestions({ counts: deepCounts, existingKeys: [], parentKeyPath: ['a', 'b.x'], query: '' })).toEqual([
      { count: 1, key: 'd' }
    ]);
  });

  it('breaks a tie in use alphabetically', () => {
    const tieCounts = countNestedKeys([{ o: { zeta: 1 } }, { o: { alpha: 1 } }]);
    expect(getNestedKeySuggestions({ counts: tieCounts, existingKeys: [], parentKeyPath: ['o'], query: '' }).map((s) => s.key)).toEqual([
      'alpha',
      'zeta'
    ]);
  });
});
