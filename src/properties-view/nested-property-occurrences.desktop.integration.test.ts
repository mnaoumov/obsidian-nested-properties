/**
 * @file
 *
 * Nested property counts in the All properties view (issue #20), against a real Obsidian. A nested property
 * whose type is set in the Properties editor is stored in `types.json` under its dotted path, so the view lists
 * it, but Obsidian counts only top-level keys, so it showed 0 and sorted last by frequency. This seeds notes,
 * assigns the dotted types the way the plugin's type menu does, opens the view and reads the counts it draws.
 *
 * Desktop-only: the file name alone picks the project. Android is deferred for the same reason as the other
 * desktop suites here: no emulator is provisioned, so an Android entry could not be verified green.
 */

import type { AllPropertiesView } from '@obsidian-typings/obsidian-public-latest';

import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeAll,
  describe,
  expect,
  it
} from 'vitest';

type OccurrencesResult = Record<string, string>;

async function runOccurrencesScenario(): Promise<OccurrencesResult> {
  return await evalInObsidian({
    async callback({ app, lib: { waitUntil } }) {
      const FOLDER = 'np-occurrences';
      const PATHS = [`${FOLDER}/a.md`, `${FOLDER}/b.md`, `${FOLDER}/c.md`];
      const OBJECT_KEY = 'counted_book.author';
      const LIST_KEY = 'counted_songs.title';
      const ABSENT_KEY = 'counted_book.publisher';
      const TYPE_KEYS = [OBJECT_KEY, LIST_KEY, ABSENT_KEY];

      async function cleanup(): Promise<void> {
        for (const path of [...PATHS, FOLDER]) {
          const existing = app.vault.getAbstractFileByPath(path);
          if (existing) {
            await app.fileManager.trashFile(existing);
          }
        }
        for (const key of TYPE_KEYS) {
          await app.metadataTypeManager.unsetType(key);
        }
      }

      await cleanup();
      await app.vault.createFolder(FOLDER);
      const files = [
        await app.vault.create(PATHS[0] ?? '', '---\ncounted_book:\n  author: Ursula\ncounted_songs:\n  - title: A\n  - artist: B\n---\n'),
        await app.vault.create(PATHS[1] ?? '', '---\ncounted_book:\n  author: Herbert\n---\n'),
        await app.vault.create(PATHS[2] ?? '', '---\ncounted_book:\n  year: 1970\ncounted_songs:\n  - title: C\n---\n')
      ];
      for (const key of TYPE_KEYS) {
        await app.metadataTypeManager.setUserType(key, 'text');
      }

      const leaf = app.workspace.getLeaf('tab');
      try {
        await waitUntil({
          message: 'the seeded notes did not reach the metadata cache',
          predicate: () => files.every((file) => Boolean(app.metadataCache.getFileCache(file)?.frontmatter?.['counted_book']))
        });
        await leaf.setViewState({ active: true, type: 'all-properties' });
        const counts: Record<string, string> = {};
        await waitUntil({
          message: 'the All properties view did not draw the nested properties',
          predicate: () => {
            const { doms } = leaf.view as AllPropertiesView;
            for (const key of TYPE_KEYS) {
              const item = doms[key];
              if (item) {
                counts[key] = item.flairEl.textContent;
              }
            }
            return TYPE_KEYS.every((key) => counts[key] !== undefined);
          }
        });
        return counts;
      } finally {
        leaf.detach();
        await cleanup();
      }
    },
    vaultPath: getTemporaryVault().path
  });
}

describe('nested property counts in the All properties view', () => {
  let counts: OccurrencesResult = {};

  beforeAll(async () => {
    counts = await runOccurrencesScenario();
  });

  it('should count the notes that carry a nested object key', () => {
    expect(counts['counted_book.author']).toBe('2');
  });

  it('should count the notes where any item of a list carries the key', () => {
    expect(counts['counted_songs.title']).toBe('2');
  });

  it('should keep a nested key no note carries at 0', () => {
    expect(counts['counted_book.publisher']).toBe('0');
  });
});
