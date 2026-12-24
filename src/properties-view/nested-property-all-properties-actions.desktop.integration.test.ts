/**
 * @file
 *
 * Rename and Delete of a nested property from the core All properties view, against a real Obsidian. The view
 * lists a nested property whose type is set under its dotted `types.json` key (`book.author`), and its Rename and
 * Delete call `app.fileManager.renameProperty` / `deleteProperty`, which on their own touch top-level keys only:
 * the type entry moved or vanished and no note changed. This seeds notes, assigns the dotted types the way the
 * plugin's type menu does, then renames and deletes through the view's own `acceptRename` / `deleteProperty` and
 * reads the notes back.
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

interface ActionsResult {
  readonly contents: Record<string, string>;
  readonly types: Record<string, null | string>;
}

async function runActionsScenario(): Promise<ActionsResult> {
  return await evalInObsidian({
    async callback({ app, lib: { waitUntil } }) {
      const FOLDER = 'np-all-properties-actions';
      const PATHS = [`${FOLDER}/a.md`, `${FOLDER}/b.md`, `${FOLDER}/c.md`];
      const TYPE_KEYS = [
        'act_book.author',
        'act_book.writer',
        'act_book.year',
        'act_book.writer.first',
        'act_book.author.first',
        'act_songs.title',
        'act_songs.name'
      ];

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
        await app.vault.create(PATHS[0] ?? '', '---\nact_book:\n  author: Ursula\n  year: 1969\n---\nBody A\n'),
        await app.vault.create(PATHS[1] ?? '', '---\nact_book:\n  author: Herbert\n---\n'),
        await app.vault.create(PATHS[2] ?? '', '---\nact_songs:\n  - title: A\n  - title: B\n    artist: X\n---\n')
      ];
      await app.metadataTypeManager.setUserType('act_book.author', 'text');
      await app.metadataTypeManager.setUserType('act_book.author.first', 'text');
      await app.metadataTypeManager.setUserType('act_book.year', 'number');
      await app.metadataTypeManager.setUserType('act_songs.title', 'text');

      const leaf = app.workspace.getLeaf('tab');
      try {
        await waitUntil({
          message: 'the seeded notes did not reach the metadata cache',
          predicate: () => files.every((file) => Boolean(app.metadataCache.getFileCache(file)?.frontmatter))
        });
        await leaf.setViewState({ active: true, type: 'all-properties' });
        const view = leaf.view as AllPropertiesView;

        async function waitForItem(key: string): Promise<NonNullable<AllPropertiesView['doms'][string]>> {
          await waitUntil({
            message: `the All properties view did not draw ${key}`,
            predicate: () => Object.hasOwn(view.doms, key)
          });
          const item = view.doms[key];
          if (!item) {
            throw new Error(`No item for ${key}`);
          }
          return item;
        }

        async function renameInView(from: string, to: string): Promise<void> {
          const item = await waitForItem(from);
          view.startRename(item);
          item.titleEl.setText(to);
          await view.acceptRename(item);
        }

        await renameInView('act_book.author', 'act_book.writer');
        await renameInView('act_songs.title', 'act_songs.name');
        await view.deleteProperty(await waitForItem('act_book.year'));

        const contents: Record<string, string> = {};
        for (const file of files) {
          contents[file.name] = await app.vault.read(file);
        }
        const types: Record<string, null | string> = {};
        for (const key of TYPE_KEYS) {
          types[key] = app.metadataTypeManager.getAssignedWidget(key);
        }
        return { contents, types };
      } finally {
        leaf.detach();
        await cleanup();
      }
    },
    vaultPath: getTemporaryVault().path
  });
}

describe('Rename and Delete of a nested property in the All properties view', () => {
  let result: ActionsResult = { contents: {}, types: {} };

  beforeAll(async () => {
    result = await runActionsScenario();
  });

  it('should rename the nested key in every note that carries it', () => {
    expect(result.contents['a.md']).toBe('---\nact_book:\n  writer: Ursula\n---\nBody A\n');
    expect(result.contents['b.md']).toBe('---\nact_book:\n  writer: Herbert\n---\n');
  });

  it('should rename the key in every item of a list', () => {
    expect(result.contents['c.md']).toBe('---\nact_songs:\n  - name: A\n  - name: B\n    artist: X\n---\n');
  });

  it('should move the types of the renamed key and of its descendants', () => {
    expect(result.types).toMatchObject({
      'act_book.author': null,
      'act_book.author.first': null,
      'act_book.writer': 'text',
      'act_book.writer.first': 'text',
      'act_songs.name': 'text',
      'act_songs.title': null
    });
  });

  it('should delete the nested key and its type', () => {
    expect(result.contents['a.md']).not.toContain('year');
    expect(result.types['act_book.year']).toBeNull();
  });
});
