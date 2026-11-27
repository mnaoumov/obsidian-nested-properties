import type { App } from 'obsidian';

import { AbstractInputSuggest } from 'obsidian';

import type { NestedKeySuggestion } from '../nested-values/nested-key-suggestions.ts';

interface NestedKeySuggestConstructorParams {
  readonly app: App;
  readonly getSuggestions: (this: void, query: string) => NestedKeySuggestion[];
  readonly inputEl: HTMLInputElement;
  readonly onChoose: (this: void, key: string) => void;
}

/**
 * Suggests, in a nested object's new key input, the keys that other notes use at the same path, most used first,
 * as Obsidian's own key input suggests the top-level property names.
 *
 * While the list shows, Obsidian's keymap takes Enter, the arrows and Escape in the window's capture phase and
 * stops them there, so the input's own `keydown` handler (Enter or Tab adds the typed key, Escape cancels) never
 * sees them.
 */
export class NestedKeySuggest extends AbstractInputSuggest<NestedKeySuggestion> {
  private readonly onChoose: (this: void, key: string) => void;
  private readonly suggestionSource: (this: void, query: string) => NestedKeySuggestion[];

  public constructor(params: NestedKeySuggestConstructorParams) {
    super(params.app, params.inputEl);
    this.suggestionSource = params.getSuggestions;
    this.onChoose = params.onChoose;
  }

  public override renderSuggestion(suggestion: NestedKeySuggestion, el: HTMLElement): void {
    el.addClass('mod-complex');
    el.createDiv({ cls: 'suggestion-content' }).createDiv({ cls: 'suggestion-title', text: suggestion.key });
    el.createDiv({ cls: 'suggestion-aux' }).createSpan({
      attr: { 'aria-label': `Used ${String(suggestion.count)} time${suggestion.count === 1 ? '' : 's'} at this path` },
      cls: 'suggestion-flair',
      text: String(suggestion.count)
    });
  }

  public override selectSuggestion(suggestion: NestedKeySuggestion): void {
    this.setValue(suggestion.key);
    this.close();
    this.onChoose(suggestion.key);
  }

  protected override getSuggestions(query: string): NestedKeySuggestion[] {
    return this.suggestionSource(query);
  }
}
