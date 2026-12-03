import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

const vault = getTemporaryVault();
const NOTE_PATH = 'nested-key-suggest.md';

// The suggestions count every note in the vault, which the suites share, so no other suite may use the `novel` key.

beforeEach(async () => {
  // The previous test leaves the focus in its new key's value, and closing that note commits the value, writing
  // the previous test's object back. So the notes are closed before they are rewritten, never after.
  await evalInObsidian({
    callback: async ({ app }) => {
      for (const leaf of app.workspace.getLeavesOfType('markdown')) {
        await leaf.setViewState({ type: 'empty' });
      }
    },
    vaultPath: vault.path
  });
  vault.populate({
    'nested-key-suggest-other-1.md': `---
novel:
  author: A
  year: 2001
  title: T
---
`,
    'nested-key-suggest-other-2.md': `---
novel:
  author: B
---
`,
    [NOTE_PATH]: `---
novel:
  title: Mine
---
`
  });
});

type PickBy = 'click' | 'enter';

interface PickParams {
  readonly pickBy: PickBy;
  readonly query: string;
}

interface PickResult {
  readonly novelKeys: string[];
  readonly suggestions: string[];
}

// The keys other notes use under `novel`, most used first, offered in the nested Add property input.
describe('suggesting nested keys used at the same path elsewhere in the vault', () => {
  it('ranks the keys by use, leaves out the ones the object has, and adds the one picked with Enter', async () => {
    const result = await pick({ pickBy: 'enter', query: 'a' });

    // `author` starts with the query and two notes use it; `year` only contains it. `title` is already there.
    expect(result.suggestions).toEqual(['author', 'year']);
    expect(result.novelKeys).toEqual(['title', 'author']);
  });

  it('adds the key picked with the mouse', async () => {
    const result = await pick({ pickBy: 'click', query: 'ye' });

    expect(result.suggestions).toEqual(['year']);
    expect(result.novelKeys).toEqual(['title', 'year']);
  });
});

/**
 * Opens the note, presses the nested Add property button of `novel`, types `query` with trusted key presses, reads
 * the suggestions shown, and picks the first one with Enter or a trusted click. It then waits for the focus to move
 * into the new key's value, as picking a key in Obsidian's own key input does.
 *
 * @param params - The query and how to pick.
 * @returns The suggestions shown and the keys `novel` has afterwards.
 */
async function pick(params: PickParams): Promise<PickResult> {
  return await evalInObsidian({
    callback: async ({ app, lib, notePath, obsidianModule, pickBy, query }) => {
      const { clickElement, pressKey, waitUntil } = lib;
      const WAIT_IN_MILLISECONDS = 3000;
      await waitUntil({
        message: 'the note to be indexed',
        predicate: () => app.vault.getFileByPath(notePath) !== null
      });
      const foundFile = app.vault.getFileByPath(notePath);
      if (!foundFile) {
        throw new Error(`${notePath} not found`);
      }
      const file = foundFile;
      // A note rewritten for this test shows the previous test's edit until the metadata cache has read it again.
      await waitUntil({
        message: 'the metadata cache to read the rewritten notes',
        predicate: () =>
          JSON.stringify(app.metadataCache.getFileCache(file)?.frontmatter?.['novel']) === JSON.stringify({ title: 'Mine' })
          && app.vault.getMarkdownFiles().filter((other) => other.path.startsWith('nested-key-suggest-other-')).every((other) => app.metadataCache.getFileCache(other)?.frontmatter?.['novel'] !== undefined),
        timeoutInMilliseconds: WAIT_IN_MILLISECONDS
      });
      await app.workspace.getLeaf(true).openFile(file);

      const view = app.workspace.getActiveViewOfType(obsidianModule.MarkdownView);
      const containerEl = view?.contentEl ?? activeDocument.body;
      const rowSelector = '.metadata-property[data-property-key="novel"]';

      function findAddButton(): HTMLElement | null {
        return containerEl.querySelector<HTMLElement>(`:scope ${rowSelector} .nested-properties-container > .nested-properties-add-property`);
      }

      function getNovel(): unknown {
        return app.metadataCache.getFileCache(file)?.frontmatter?.['novel'];
      }

      function getSuggestionEls(): HTMLElement[] {
        return [...activeDocument.body.querySelectorAll<HTMLElement>(':scope .suggestion-container .suggestion-item')];
      }

      await waitUntil({
        message: 'the nested Add property button of novel to render',
        predicate: () => findAddButton() !== null,
        timeoutInMilliseconds: WAIT_IN_MILLISECONDS
      });
      const rowEl = containerEl.querySelector<HTMLElement>(`:scope ${rowSelector}`);
      if (rowEl?.hasClass('is-collapsed')) {
        rowEl.querySelector<HTMLElement>(':scope .nested-properties-collapse-btn')?.click();
      }
      const addButton = findAddButton();
      if (!addButton) {
        throw new Error('the nested Add property button of novel did not render');
      }
      await clickElement({ element: addButton });
      await waitUntil({
        message: 'the new key input to take the focus',
        predicate: () => {
          const focusedEl = activeDocument.activeElement;
          return focusedEl?.hasClass('nested-properties-add-property-input') === true;
        },
        timeoutInMilliseconds: WAIT_IN_MILLISECONDS
      });

      for (const character of query) {
        await pressKey({ key: character });
      }
      await waitUntil({
        message: `the suggestions for ${query} to show`,
        // The list opens on focus, before any key is typed, and is refreshed after each key press.
        predicate: () => {
          const titles = getSuggestionEls().map((el) => el.querySelector(':scope .suggestion-title')?.textContent ?? '');
          return titles.length > 0 && titles.every((title) => title.includes(query));
        },
        timeoutInMilliseconds: WAIT_IN_MILLISECONDS
      });
      const suggestions = getSuggestionEls().map((el) => el.querySelector(':scope .suggestion-title')?.textContent ?? '');

      const novelBefore = JSON.stringify(getNovel());
      const firstSuggestionEl = getSuggestionEls()[0];
      if (pickBy === 'click' && firstSuggestionEl) {
        await clickElement({ element: firstSuggestionEl });
      } else {
        await pressKey({ key: 'Enter' });
      }
      await waitUntil({
        message: 'novel to change',
        predicate: () => getNovel() !== undefined && JSON.stringify(getNovel()) !== novelBefore,
        timeoutInMilliseconds: WAIT_IN_MILLISECONDS
      });

      const newKey = suggestions[0] ?? '';
      const newValueSelector = `:scope .metadata-property[data-path="${CSS.escape(`${notePath}:novel.${newKey}`)}"] > .metadata-property-value`;
      await waitUntil({
        message: `the focus to move into the value of novel.${newKey}`,
        predicate: () => containerEl.querySelector(newValueSelector)?.contains(activeDocument.activeElement) ?? false,
        timeoutInMilliseconds: WAIT_IN_MILLISECONDS
      });

      return { novelKeys: Object.keys(getNovel() as object), suggestions };
    },
    input: { notePath: NOTE_PATH, pickBy: params.pickBy, query: params.query },
    vaultPath: vault.path
  });
}
