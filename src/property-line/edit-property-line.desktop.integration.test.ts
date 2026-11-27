import { evalInObsidian } from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

const NOTE_PATH = 'edit-property-line.md';
const NOTE_CONTENT = `---
# a comment that must survive
title: Old title  # keep me
count: 3
tags:
  - a
---
Body
`;

const vault = getTemporaryVault();

beforeEach(() => {
  vault.populate({ [NOTE_PATH]: NOTE_CONTENT });
});

interface EditLineParams {
  readonly key?: string;
  readonly line: number;
  readonly value: string;
}

interface EditLineResult {
  readonly content: string;
  readonly focusedFieldIndex: number;
  readonly initialKey: string;
  readonly initialValue: string;
}

describe('Edit property line', () => {
  it('opens the popover focused on the value and rewrites only that line', async () => {
    const result = await editLine({ line: 2, value: 'New: title' });

    expect(result.initialKey).toBe('title');
    expect(result.initialValue).toBe('Old title');
    expect(result.focusedFieldIndex).toBe(1);
    expect(result.content).toBe(NOTE_CONTENT.replace('title: Old title  # keep me', 'title: "New: title"  # keep me'));
  });

  it('renames the key in place', async () => {
    const result = await editLine({ key: 'amount', line: 3, value: '4' });

    expect(result.content).toBe(NOTE_CONTENT.replace('count: 3', 'amount: 4'));
  });

  it('is offered on a property line, and not on a list item, the body or the delimiters', async () => {
    const availability = await evalInObsidian({
      callback: async ({ app, obsidianModule }) => {
        const file = app.vault.getFileByPath('edit-property-line.md');
        if (!file) {
          throw new Error('edit-property-line.md not found');
        }
        const leaf = app.workspace.getLeaf(true);
        await leaf.openFile(file, { active: true, state: { mode: 'source', source: true } });
        const view = leaf.view;
        if (!(view instanceof obsidianModule.MarkdownView)) {
          throw new TypeError('no markdown view');
        }
        const command = app.commands.findCommand('nested-properties:edit-property-line');
        const checkCallback = command?.editorCheckCallback;
        if (!checkCallback) {
          throw new Error('the command has no editor check callback');
        }
        const result: Record<number, boolean | undefined> = {};
        for (const line of [0, 2, 4, 5, 6, 7]) {
          view.editor.setCursor({ ch: 0, line });
          result[line] = checkCallback(true, view.editor, view) ?? undefined;
        }
        leaf.detach();
        return result;
      },
      vaultPath: vault.path
    });

    // Line 4 (`tags:` over a block list) is offered: the command then explains that it edits only one-line values.
    expect(availability).toEqual({ 0: false, 2: true, 4: true, 5: false, 6: false, 7: false });
  });
});

/**
 * Opens the note in Source mode, puts the caret on `line`, runs the command, types into the popover's fields with
 * real key presses and confirms with Enter, then reads the note back.
 *
 * @param params - The line and the new key and value.
 * @returns What the popover showed, which field had the focus, and the note's content afterwards.
 */
async function editLine(params: EditLineParams): Promise<EditLineResult> {
  return await evalInObsidian({
    callback: async ({ app, key, lib, line, noteContent, obsidianModule, value }) => {
      const { pressKey, waitUntil } = lib;
      const file = app.vault.getFileByPath('edit-property-line.md');
      if (!file) {
        throw new Error('edit-property-line.md not found');
      }
      for (const leaf of app.workspace.getLeavesOfType('markdown')) {
        await leaf.setViewState({ type: 'empty' });
      }
      // The note was just rewritten on disk for this test; the vault must have read it back before it is opened.
      await waitUntil({
        message: 'the vault to read the rewritten note',
        predicate: async () => (await app.vault.read(file)) === noteContent,
        timeoutInMilliseconds: 3000
      });
      const contentBefore = noteContent;
      const leaf = app.workspace.getLeaf(true);
      await leaf.openFile(file, { active: true, state: { mode: 'source', source: true } });
      const view = leaf.view;
      if (!(view instanceof obsidianModule.MarkdownView)) {
        throw new TypeError('no markdown view');
      }
      await waitUntil({
        message: 'the editor to show the rewritten note',
        predicate: () => view.editor.getValue() === noteContent,
        timeoutInMilliseconds: 3000
      });
      view.editor.focus();
      view.editor.setCursor({ ch: 0, line });

      if (!app.commands.executeCommandById('nested-properties:edit-property-line')) {
        throw new Error('the command was not available on the line');
      }

      function findInputs(): HTMLInputElement[] {
        const activeEl = activeDocument.activeElement;
        const popoverEl = activeEl instanceof HTMLInputElement ? activeEl.closest('.menu') : null;
        return popoverEl ? [...popoverEl.querySelectorAll('input')] : [];
      }

      await waitUntil({
        message: 'the popover to open with the focus in a field',
        predicate: () => findInputs().length === 2,
        timeoutInMilliseconds: 3000
      });

      const inputs = findInputs();
      const [keyInput, valueInput] = inputs;
      if (!keyInput || !valueInput) {
        throw new Error('the popover has no key and value fields');
      }
      const initialKey = keyInput.value;
      const initialValue = valueInput.value;
      const focusedFieldIndex = inputs.indexOf(activeDocument.activeElement as HTMLInputElement);

      async function typeInto(inputEl: HTMLInputElement, text: string): Promise<void> {
        inputEl.focus();
        inputEl.select();
        for (const character of text) {
          await pressKey({ key: character });
        }
        await waitUntil({
          message: `the typed text "${text}" to reach the field`,
          predicate: () => inputEl.value === text,
          timeoutInMilliseconds: 3000
        });
      }

      if (key !== null) {
        await typeInto(keyInput, key);
      }
      await typeInto(valueInput, value);
      await pressKey({ key: 'Enter' });

      await waitUntil({
        message: 'the note to change',
        predicate: () => view.editor.getValue() !== contentBefore,
        timeoutInMilliseconds: 3000
      });
      const content = view.editor.getValue();
      await view.save();
      leaf.detach();
      return { content, focusedFieldIndex, initialKey, initialValue };
    },
    input: { key: params.key ?? null, line: params.line, noteContent: NOTE_CONTENT, value: params.value },
    vaultPath: vault.path
  });
}
