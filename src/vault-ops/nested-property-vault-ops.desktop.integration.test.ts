/**
 * @file
 *
 * Shared integration suite that exercises the vault-wide nested-property RENAME and DELETE commands
 * (issue #6) end-to-end against a real Obsidian. Obsidian's built-in "All properties" view exposes only
 * top-level names, so `NestedPropertyVaultOpsComponent` surfaces nested paths through commands gated
 * behind the shared `selectItem` picker plus a `prompt` (rename) / `confirm` (delete) modal.
 *
 * The flow driven here is exactly the one a user drives: run the command, pick the nested path from the
 * real fuzzy picker DOM, then answer the real prompt/confirm modal DOM. The assertion is the observable
 * effect — the nested key is renamed across every note (via `@mnaoumov/obsidian-lib`'s `processFrontmatter`,
 * which wraps the write in the shared `process()` primitive) or removed from them.
 *
 * Desktop-only: the file name alone picks the project. Android is DEFERRED because no emulator /
 * Appium server is provisioned here, so an android entry could not be verified green -- that missing
 * provisioning is the specific reason. The body is platform-agnostic, so enabling Android later is a rename to
 * `*.cross-platform.integration.test.ts`.
 */

import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  describe,
  expect,
  it
} from 'vitest';

describe('Nested property vault-wide operations', () => {
  it('renames a nested property across every note that has it', async () => {
    const result = await evalInObsidian({
      async callback({ app, lib: { waitUntil } }) {
        /*
         * Under the transport's ~30s per-closure cap, not at it.
         * Five waits share this one budget, with the two dialog waits of the cleanup beside them.
         * At 20_000 apiece those five declared 100s.
         * The eval is killed at the cap first and reported as a bare transport timeout.
         * That names the harness rather than the wait that overran.
         * Each step here - a cache parse, a modal opening, a vault-wide rewrite - lands in well under a second.
         */
        const MODAL_CLOSE_TIMEOUT_IN_MILLISECONDS = 2000;
        const WAIT_TIMEOUT_IN_MILLISECONDS = 5000;
        const FOLDER = 'np-vault-ops-rename';
        const FROM_PATH = 'npVaultOpsRename.owner';
        const TO_PATH = 'npVaultOpsRename.maintainer';
        const FILE_A = `${FOLDER}/a.md`;
        const FILE_B = `${FOLDER}/b.md`;
        const RENAME_COMMAND_ID = 'nested-properties:rename-nested-property-across-vault';

        async function cleanup(): Promise<void> {
          for (const containerEl of activeDocument.querySelectorAll(':scope .modal-container')) {
            // Obsidian 1.13 renamed the class of the close button from the first to the second. A picker has none, so its
            // dimmed background closes it.
            const closeEl = containerEl.querySelector<HTMLElement>('.modal-close-button, .modal-header-button')
              ?? containerEl.querySelector<HTMLElement>('.modal-bg');
            closeEl?.click();
          }
          for (const path of [FILE_A, FILE_B, FOLDER]) {
            const existing = app.vault.getAbstractFileByPath(path);
            if (existing) {
              await app.fileManager.trashFile(existing);
            }
          }
          await waitUntil({
            message: 'a dialog did not close',
            predicate: () => activeDocument.querySelector(':scope .modal-container') === null,
            timeoutInMilliseconds: MODAL_CLOSE_TIMEOUT_IN_MILLISECONDS
          });
        }

        await cleanup();
        await app.vault.createFolder(FOLDER);
        const fileA = await app.vault.create(FILE_A, '---\nnpVaultOpsRename:\n  owner: alice\n---\n');
        const fileB = await app.vault.create(FILE_B, '---\nnpVaultOpsRename:\n  owner: bob\n---\n');

        try {
          // Both notes must be parsed into the metadata cache before the command scans them.
          await waitUntil({
            message: 'seeded frontmatter did not reach the metadata cache',
            predicate: () =>
              Boolean(app.metadataCache.getFileCache(fileA)?.frontmatter?.['npVaultOpsRename'])
              && Boolean(app.metadataCache.getFileCache(fileB)?.frontmatter?.['npVaultOpsRename']),
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });

          app.commands.executeCommandById(RENAME_COMMAND_ID);

          // Step 1: the fuzzy picker of nested paths. Filter to our unique path, then click it.
          await waitUntil({
            message: 'nested property picker did not open',
            predicate: () => activeDocument.querySelector(':scope .select-item-modal .prompt-input') !== null,
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          const pickerInput = activeDocument.querySelector(':scope .select-item-modal .prompt-input');
          if (!(pickerInput instanceof HTMLInputElement)) {
            throw new TypeError('picker input not found');
          }
          pickerInput.value = FROM_PATH;
          pickerInput.dispatchEvent(new Event('input'));
          await waitUntil({
            message: 'nested path suggestion did not appear',
            predicate: () =>
              [...activeDocument.querySelectorAll(':scope .select-item-modal .suggestion-item')]
                .some((el) => el.textContent.includes(FROM_PATH)),
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          const suggestion = [...activeDocument.querySelectorAll<HTMLElement>(':scope .select-item-modal .suggestion-item')]
            .find((el) => el.textContent.includes(FROM_PATH));
          if (!suggestion) {
            throw new Error('nested path suggestion not found');
          }
          suggestion.click();

          // Step 2: the rename prompt (pre-filled with the current path). Type the new path + confirm.
          await waitUntil({
            message: 'rename prompt did not open',
            predicate: () => activeDocument.querySelector(':scope .prompt-modal .text-box') !== null,
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          const promptInput = activeDocument.querySelector(':scope .prompt-modal .text-box');
          if (!(promptInput instanceof HTMLInputElement)) {
            throw new TypeError('rename prompt input not found');
          }
          promptInput.value = TO_PATH;
          promptInput.dispatchEvent(new Event('input'));
          const okButton = activeDocument.querySelector(':scope .prompt-modal .ok-button');
          if (!(okButton instanceof HTMLElement)) {
            throw new TypeError('rename prompt OK button not found');
          }
          okButton.click();

          // Step 3: the observable effect — both notes now carry the renamed leaf key.
          await waitUntil({
            message: 'nested property was not renamed across both notes',
            predicate: async () => {
              const contentA = await app.vault.read(fileA);
              const contentB = await app.vault.read(fileB);
              return contentA.includes('maintainer: alice') && !contentA.includes('owner:')
                && contentB.includes('maintainer: bob') && !contentB.includes('owner:');
            },
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });

          return {
            contentA: await app.vault.read(fileA),
            contentB: await app.vault.read(fileB)
          };
        } finally {
          await cleanup();
        }
      },
      vaultPath: getTemporaryVault().path
    });

    expect(result.contentA).toContain('maintainer: alice');
    expect(result.contentA).not.toContain('owner:');
    expect(result.contentB).toContain('maintainer: bob');
    expect(result.contentB).not.toContain('owner:');
  });

  it('deletes a nested property from every note that has it', async () => {
    const result = await evalInObsidian({
      async callback({ app, lib: { waitUntil } }) {
        /*
         * Under the transport's ~30s per-closure cap, not at it.
         * Five waits share this one budget, with the two dialog waits of the cleanup beside them.
         * At 20_000 apiece those five declared 100s.
         * The eval is killed at the cap first and reported as a bare transport timeout.
         * That names the harness rather than the wait that overran.
         * Each step here - a cache parse, a modal opening, a vault-wide rewrite - lands in well under a second.
         */
        const MODAL_CLOSE_TIMEOUT_IN_MILLISECONDS = 2000;
        const WAIT_TIMEOUT_IN_MILLISECONDS = 5000;
        const FOLDER = 'np-vault-ops-delete';
        const PATH = 'npVaultOpsDelete.channel';
        const FILE_A = `${FOLDER}/a.md`;
        const FILE_B = `${FOLDER}/b.md`;
        const DELETE_COMMAND_ID = 'nested-properties:delete-nested-property-across-vault';

        async function cleanup(): Promise<void> {
          for (const containerEl of activeDocument.querySelectorAll(':scope .modal-container')) {
            // Obsidian 1.13 renamed the class of the close button from the first to the second. A picker has none, so its
            // dimmed background closes it.
            const closeEl = containerEl.querySelector<HTMLElement>('.modal-close-button, .modal-header-button')
              ?? containerEl.querySelector<HTMLElement>('.modal-bg');
            closeEl?.click();
          }
          for (const path of [FILE_A, FILE_B, FOLDER]) {
            const existing = app.vault.getAbstractFileByPath(path);
            if (existing) {
              await app.fileManager.trashFile(existing);
            }
          }
          await waitUntil({
            message: 'a dialog did not close',
            predicate: () => activeDocument.querySelector(':scope .modal-container') === null,
            timeoutInMilliseconds: MODAL_CLOSE_TIMEOUT_IN_MILLISECONDS
          });
        }

        await cleanup();
        await app.vault.createFolder(FOLDER);
        const fileA = await app.vault.create(FILE_A, '---\nnpVaultOpsDelete:\n  channel: beta\n  keep: yes\n---\n');
        const fileB = await app.vault.create(FILE_B, '---\nnpVaultOpsDelete:\n  channel: alpha\n  keep: yes\n---\n');

        try {
          await waitUntil({
            message: 'seeded frontmatter did not reach the metadata cache',
            predicate: () =>
              Boolean(app.metadataCache.getFileCache(fileA)?.frontmatter?.['npVaultOpsDelete'])
              && Boolean(app.metadataCache.getFileCache(fileB)?.frontmatter?.['npVaultOpsDelete']),
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });

          app.commands.executeCommandById(DELETE_COMMAND_ID);

          // Step 1: the fuzzy picker of nested paths.
          await waitUntil({
            message: 'nested property picker did not open',
            predicate: () => activeDocument.querySelector(':scope .select-item-modal .prompt-input') !== null,
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          const pickerInput = activeDocument.querySelector(':scope .select-item-modal .prompt-input');
          if (!(pickerInput instanceof HTMLInputElement)) {
            throw new TypeError('picker input not found');
          }
          pickerInput.value = PATH;
          pickerInput.dispatchEvent(new Event('input'));
          await waitUntil({
            message: 'nested path suggestion did not appear',
            predicate: () =>
              [...activeDocument.querySelectorAll(':scope .select-item-modal .suggestion-item')]
                .some((el) => el.textContent.includes(PATH)),
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          const suggestion = [...activeDocument.querySelectorAll<HTMLElement>(':scope .select-item-modal .suggestion-item')]
            .find((el) => el.textContent.includes(PATH));
          if (!suggestion) {
            throw new Error('nested path suggestion not found');
          }
          suggestion.click();

          // Step 2: the delete confirmation.
          await waitUntil({
            message: 'delete confirmation did not open',
            predicate: () => activeDocument.querySelector(':scope .confirm-modal .ok-button') !== null,
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });
          const okButton = activeDocument.querySelector(':scope .confirm-modal .ok-button');
          if (!(okButton instanceof HTMLElement)) {
            throw new TypeError('confirm OK button not found');
          }
          okButton.click();

          // Step 3: the observable effect — the leaf key is gone from both notes, siblings preserved.
          await waitUntil({
            message: 'nested property was not deleted across both notes',
            predicate: async () => {
              const contentA = await app.vault.read(fileA);
              const contentB = await app.vault.read(fileB);
              return !contentA.includes('channel:') && contentA.includes('keep: yes')
                && !contentB.includes('channel:') && contentB.includes('keep: yes');
            },
            timeoutInMilliseconds: WAIT_TIMEOUT_IN_MILLISECONDS
          });

          return {
            contentA: await app.vault.read(fileA),
            contentB: await app.vault.read(fileB)
          };
        } finally {
          await cleanup();
        }
      },
      vaultPath: getTemporaryVault().path
    });

    expect(result.contentA).not.toContain('channel:');
    expect(result.contentA).toContain('keep: yes');
    expect(result.contentB).not.toContain('channel:');
    expect(result.contentB).toContain('keep: yes');
  });
});
