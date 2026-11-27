import type { App as AppOriginal } from 'obsidian';

import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { App } from 'obsidian-test-mocks/obsidian';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { NestedKeySuggestion } from '../nested-values/nested-key-suggestions.ts';

import { NestedKeySuggest } from './nested-key-suggest.ts';

interface SuggestTestAccess {
  readonly getSuggestions: (query: string) => NestedKeySuggestion[];
}

describe('NestedKeySuggest', () => {
  let app: AppOriginal;
  let inputEl: HTMLInputElement;

  beforeEach(() => {
    app = castTo<AppOriginal>(App.createConfigured__());
    inputEl = createEl('input');
  });

  it('asks its source for the suggestions of the typed text', () => {
    const getSuggestions = vi.fn(() => [{ count: 2, key: 'author' }]);
    const suggest = new NestedKeySuggest({ app, getSuggestions, inputEl, onChoose: vi.fn() });

    expect(castTo<SuggestTestAccess>(suggest).getSuggestions('au')).toEqual([{ count: 2, key: 'author' }]);
    expect(getSuggestions).toHaveBeenCalledWith('au');
  });

  it('shows the key with how often it is used at the path', () => {
    const suggest = new NestedKeySuggest({ app, getSuggestions: vi.fn(() => []), inputEl, onChoose: vi.fn() });
    const el = createDiv();

    suggest.renderSuggestion({ count: 3, key: 'author' }, el);
    expect(el.hasClass('mod-complex')).toBe(true);
    expect(el.querySelector(':scope .suggestion-title')?.textContent).toBe('author');
    const flairEl = el.querySelector(':scope .suggestion-flair');
    expect(flairEl?.textContent).toBe('3');
    expect(flairEl?.getAttribute('aria-label')).toBe('Used 3 times at this path');

    const singleEl = createDiv();
    suggest.renderSuggestion({ count: 1, key: 'year' }, singleEl);
    expect(singleEl.querySelector(':scope .suggestion-flair')?.getAttribute('aria-label')).toBe('Used 1 time at this path');
  });

  it('puts the picked key into the input, closes and reports it', () => {
    const onChoose = vi.fn();
    const suggest = new NestedKeySuggest({ app, getSuggestions: vi.fn(() => []), inputEl, onChoose });
    const closeSpy = vi.spyOn(suggest, 'close');

    suggest.selectSuggestion({ count: 1, key: 'year' });

    expect(inputEl.value).toBe('year');
    expect(closeSpy).toHaveBeenCalled();
    expect(onChoose).toHaveBeenCalledWith('year');
  });
});
