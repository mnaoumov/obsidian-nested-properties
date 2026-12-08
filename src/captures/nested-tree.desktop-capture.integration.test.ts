/**
 * @file
 *
 * Records the README's hero film: a note with nested properties, first as Obsidian's Properties panel shows
 * it on its own, then with the plugin on, each nested value a row with a one-line summary, then two nodes
 * opened one level after another down to the deepest key.
 *
 * It writes PNG frames and a manifest into `demo-films/nested-tree/` through `startFilm()`, and
 * `npm run capture:films` then encodes them into `images/films/` with `encode-demo-films`. The frames are
 * ignored by git; the GIF, the MP4 and the poster are committed.
 *
 * **The film ends on the frame it began with**, so the GIF does not jump when it repeats: the last step
 * turns the plugin off again and shoots. `encode-demo-films --loop=fail` refuses the film otherwise.
 *
 * The staged note is the one the store screenshots use (`src/demo/screenshots.desktop-capture.integration.test.ts`),
 * so the film and the screenshots show the same data.
 *
 * Excluded from `npm run test:integration` by its file name, and routed by file to the
 * `capture-films:desktop` project in `scripts/vitest-config.ts`.
 */

import type { WorkspaceSidedock } from 'obsidian';

import { startFilm } from '@mnaoumov/obsidian-dev-toolkit/demo-films/film-recorder';
import { join } from 'node:path';
import process from 'node:process';
import {
  applyObsidianTheme,
  captureObsidianScreenshot,
  evalInObsidian,
  readPngDimensions
} from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeAll,
  describe,
  expect,
  it
} from 'vitest';

const PLUGIN_ID = 'nested-properties';

/**
 * The README film shape: 1200x720 CSS pixels, shown at width 600.
 */
const WIDTH_IN_PIXELS = 1200;
const HEIGHT_IN_PIXELS = 720;

const FILMS_DIRECTORY = join(process.cwd(), 'demo-films');
const FILM_NAME = 'nested-tree';

const NOTE_PATH = 'Film/Project.md';

/**
 * A render settle: a wait can say the state behind a frame has arrived, never that its pixels have.
 */
const SETTLE_DELAY_IN_MILLISECONDS = 1000;

/**
 * Under the transport's ~30s per-closure cap, so an overrun names the wait rather than the transport.
 */
const SETTLE_TIMEOUT_IN_MILLISECONDS = 12_000;

beforeAll(async () => {
  const vault = getTemporaryVault();

  vault.populate({ [NOTE_PATH]: buildNote() });
  await vault.syncToDevice();

  await applyObsidianTheme({ theme: 'dark', vaultPath: vaultPath() });

  await evalInObsidian({
    async callback({ app, lib: { useVaultConfig, waitUntil }, notePath, settleDelayInMilliseconds, settleTimeoutInMilliseconds }) {
      await waitUntil({
        message: 'the staged note to appear in the vault',
        predicate: () => Boolean(app.vault.getFileByPath(notePath)),
        timeoutInMilliseconds: settleTimeoutInMilliseconds
      });

      // The Properties panel is the subject: no file explorer, no right dock.
      app.workspace.leftSplit.collapse();
      (app.workspace.rightSplit as WorkspaceSidedock).setSize(0);
      app.workspace.rightSplit.collapse();

      // The capture vault is thrown away after the run, so the overrides are never restored.
      await useVaultConfig({ values: { propertiesInDocument: 'visible', showInlineTitle: false } });
      app.updateInlineTitleDisplay();

      await sleep(settleDelayInMilliseconds);
    },
    input: {
      notePath: NOTE_PATH,
      settleDelayInMilliseconds: SETTLE_DELAY_IN_MILLISECONDS,
      settleTimeoutInMilliseconds: SETTLE_TIMEOUT_IN_MILLISECONDS
    },
    vaultPath: vaultPath()
  });
});

describe('desktop demo film', () => {
  it('nested-tree - nested values become a tree you can open', async () => {
    await setPluginEnabled(false);
    await openNote();

    const film = await startFilm({ filmsFolder: FILMS_DIRECTORY, name: FILM_NAME, theme: 'dark' });

    await film.shot(await shoot(), { caption: 'Without the plugin: nested values have nowhere to go', hold: 2 });

    await setPluginEnabled(true);
    await openNote();
    await film.shot(await shoot(), { caption: 'With Nested Properties: one readable row per nested value', hold: 2 });

    await toggleRow('address');
    await film.shot(await shoot(), { caption: 'Open a node to see and edit every key in it', hold: 1.5 });

    await toggleRow('geo');
    await film.shot(await shoot(), { caption: 'Down to any depth', hold: 1.5 });

    await setPluginEnabled(false);
    await openNote();
    await film.shot(await shoot(), { caption: 'Without the plugin: nested values have nowhere to go', hold: 0.5 });

    const manifest = await film.finish();
    expect(manifest.frames).toHaveLength(5);

    await setPluginEnabled(true);
  });
});

/**
 * Builds the staged note: the store screenshots' nested object, three levels deep.
 *
 * @returns The note's Markdown.
 */
function buildNote(): string {
  return '---\n'
    + 'status: active\n'
    + 'owner:\n'
    + '  name: Ada Lovelace\n'
    + '  email: ada@example.com\n'
    + 'address:\n'
    + '  street: 123 Main St\n'
    + '  city: Metropolis\n'
    + '  geo:\n'
    + '    latitude: 40.7128\n'
    + '    longitude: -74.006\n'
    + '---\n'
    + '# Project\n';
}

/**
 * Opens the staged note in a fresh tab, closing the others, and waits for its Properties panel.
 */
async function openNote(): Promise<void> {
  await evalInObsidian({
    async callback({ app, lib: { waitUntil }, notePath, settleDelayInMilliseconds, settleTimeoutInMilliseconds }) {
      // Let the previous capture's device-metrics override clear before anything is laid out again.
      const RESIZE_SETTLE_DELAY_IN_MILLISECONDS = 2000;
      await sleep(RESIZE_SETTLE_DELAY_IN_MILLISECONDS);

      const file = app.vault.getFileByPath(notePath);
      if (!file) {
        throw new Error(`Note is missing from the vault: ${notePath}`);
      }

      // A fresh tab each time, so the panel is rendered by whichever widget set is loaded now.
      const leaf = app.workspace.getLeaf('tab');
      await leaf.openFile(file);
      for (const other of app.workspace.getLeavesOfType('markdown')) {
        if (other !== leaf) {
          other.detach();
        }
      }

      await waitUntil({
        message: 'the Properties panel to render',
        predicate: () => document.querySelectorAll('.workspace-leaf.mod-active .metadata-property').length > 0,
        timeoutInMilliseconds: settleTimeoutInMilliseconds
      });

      await sleep(settleDelayInMilliseconds);
    },
    input: {
      notePath: NOTE_PATH,
      settleDelayInMilliseconds: SETTLE_DELAY_IN_MILLISECONDS,
      settleTimeoutInMilliseconds: SETTLE_TIMEOUT_IN_MILLISECONDS
    },
    vaultPath: vaultPath()
  });
}

/**
 * Enables or disables the plugin.
 *
 * @param isEnabled - Whether the plugin should be on.
 */
async function setPluginEnabled(isEnabled: boolean): Promise<void> {
  await evalInObsidian({
    async callback({ app, isEnabled: shouldEnable, pluginId, settleDelayInMilliseconds }) {
      if (shouldEnable) {
        await app.plugins.enablePlugin(pluginId);
      } else {
        await app.plugins.disablePlugin(pluginId);
      }

      await sleep(settleDelayInMilliseconds);
    },
    input: { isEnabled, pluginId: PLUGIN_ID, settleDelayInMilliseconds: SETTLE_DELAY_IN_MILLISECONDS },
    vaultPath: vaultPath()
  });
}

async function shoot(): Promise<Uint8Array> {
  const bytes = await captureObsidianScreenshot({
    heightInPixels: HEIGHT_IN_PIXELS,
    vaultPath: vaultPath(),
    widthInPixels: WIDTH_IN_PIXELS
  });

  expect(readPngDimensions(bytes)).toStrictEqual({
    heightInPixels: HEIGHT_IN_PIXELS,
    widthInPixels: WIDTH_IN_PIXELS
  });

  return bytes;
}

/**
 * Opens a collapsed row with a trusted click on its expand toggle, then parks the pointer off the panel.
 *
 * @param keyName - The key of the row to open, e.g. `geo`.
 */
async function toggleRow(keyName: string): Promise<void> {
  await evalInObsidian({
    async callback({ keyName: name, lib: { clickElement, waitUntil }, settleDelayInMilliseconds, settleTimeoutInMilliseconds }) {
      function findRow(): HTMLElement | null {
        for (const candidate of document.querySelectorAll<HTMLElement>('.workspace-leaf.mod-active .nested-properties-collapsible')) {
          const keyInput = candidate.querySelector(':scope > .metadata-property-key .metadata-property-key-input');
          const key = keyInput instanceof HTMLInputElement ? keyInput.value : keyInput?.textContent;
          if (key === name) {
            return candidate;
          }
        }
        return null;
      }

      const row = findRow();
      const toggle = row?.querySelector(':scope > .metadata-property-key .nested-properties-collapse-btn');
      if (!(toggle instanceof HTMLElement)) {
        throw new TypeError(`No collapsible row on screen named ${name}`);
      }

      await clickElement({ element: toggle });

      await waitUntil({
        message: `the ${name} row to open`,
        predicate: () => findRow()?.classList.contains('is-collapsed') === false,
        timeoutInMilliseconds: settleTimeoutInMilliseconds
      });

      // Park the pointer on the empty note body, so no hover highlight is filmed.
      const body = document.querySelector('.workspace-leaf.mod-active .cm-content');
      if (body instanceof HTMLElement) {
        await clickElement({ element: body });
      }

      await sleep(settleDelayInMilliseconds);
    },
    input: {
      keyName,
      settleDelayInMilliseconds: SETTLE_DELAY_IN_MILLISECONDS,
      settleTimeoutInMilliseconds: SETTLE_TIMEOUT_IN_MILLISECONDS
    },
    vaultPath: vaultPath()
  });
}

function vaultPath(): string {
  return getTemporaryVault().path;
}
