import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

const vault = getTemporaryVault();

beforeEach(() => {
  vault.populate({
    'close-note-list.md': `---
entries:
  - a
  - b
---
`,
    'close-note-mixed-list.md': `---
entries:
  - a
  - b: 1
---
`,
    'close-note-object.md': `---
entries:
  a: 1
  due: 2026-01-02
---
`
  });
});

describe('closing a note with nested properties (issue #18)', () => {
  it.each([
    'close-note-object.md',
    'close-note-mixed-list.md'
  ])('opens another note in place of %s', async (path) => {
    const openedPath = await evalInObsidian({
      callback: async ({ app, lib: { waitUntil }, nestedPath, obsidianModule: { MarkdownView } }) => {
        await waitUntil({
          message: 'the notes to be indexed',
          predicate: () => app.vault.getFileByPath(nestedPath) !== null && app.vault.getFileByPath('close-note-list.md') !== null
        });
        const nestedFile = app.vault.getFileByPath(nestedPath);
        const listFile = app.vault.getFileByPath('close-note-list.md');
        if (!nestedFile || !listFile) {
          throw new Error('The notes were not found');
        }

        const leaf = app.workspace.getLeaf(true);
        await leaf.openFile(nestedFile);
        await waitUntil({
          message: 'the nested property to render',
          predicate: () => leaf.view.containerEl.querySelector(':scope .metadata-container .nested-properties-container') !== null
        });

        await leaf.openFile(listFile);
        await waitUntil({
          message: 'the list property to render',
          predicate: () => leaf.view.containerEl.querySelector(':scope .metadata-property[data-property-key="entries"] .multi-select-pill') !== null
        });
        return leaf.view instanceof MarkdownView ? leaf.view.file?.path ?? null : null;
      },
      input: { nestedPath: path },
      vaultPath: vault.path
    });

    expect(openedPath).toBe('close-note-list.md');
  });
});
