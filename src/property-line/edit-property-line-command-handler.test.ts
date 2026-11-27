import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type {
  App,
  Editor,
  EditorPosition,
  MarkdownFileInfo
} from 'obsidian';

import { editFieldsInPopover } from '@mnaoumov/obsidian-lib/popovers/field-popover';
import { createAnchorFromSelection } from '@mnaoumov/obsidian-lib/popovers/popover-anchor';
import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { MarkdownView } from 'obsidian';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import {
  EditPropertyLineCommandHandler,
  LINE_CHANGED_NOTICE,
  MULTI_LINE_VALUE_NOTICE
} from './edit-property-line-command-handler.ts';

vi.mock('@mnaoumov/obsidian-lib/popovers/field-popover', () => ({
  editFieldsInPopover: vi.fn()
}));

vi.mock('@mnaoumov/obsidian-lib/popovers/popover-anchor', () => ({
  createAnchorFromSelection: vi.fn(() => ({ kind: 'anchor' }))
}));

const mockEditFieldsInPopover = vi.mocked(editFieldsInPopover);
const mockCreateAnchorFromSelection = vi.mocked(createAnchorFromSelection);

const plainContext = castTo<MarkdownFileInfo>({});
const NOTE = '---\ntitle: Old\ncount: 3\ntags:\n  - a\n---\nBody';

interface FakeEditor {
  readonly editor: Editor;
  readonly getText: () => string;
  readonly setText: (text: string) => void;
}

interface HandlerInternals {
  readonly executeEditor: (editor: Editor, context: MarkdownFileInfo) => Promise<void>;
  readonly shouldAddToEditorMenu: (editor: Editor, context: MarkdownFileInfo) => boolean;
}

interface Setup {
  readonly getAssignedWidget: ReturnType<typeof vi.fn>;
  readonly handler: EditPropertyLineCommandHandler;
  readonly showNotice: ReturnType<typeof vi.fn>;
}

function createFakeEditor(cursorLine: number): FakeEditor {
  let lines = NOTE.split('\n');
  const editor = castTo<Editor>({
    getCursor: (): EditorPosition => ({ ch: 0, line: cursorLine }),
    getLine: (line: number): string => lines[line] ?? '',
    lineCount: (): number => lines.length,
    replaceRange: vi.fn((replacement: string, from: EditorPosition, to: EditorPosition) => {
      const line = lines[from.line] ?? '';
      lines[from.line] = line.slice(0, from.ch) + replacement + line.slice(to.ch);
    })
  });
  return {
    editor,
    getText: (): string => lines.join('\n'),
    setText: (newText: string): void => {
      lines = newText.split('\n');
    }
  };
}

async function execute(handler: EditPropertyLineCommandHandler, editor: Editor, context: MarkdownFileInfo): Promise<void> {
  await castTo<HandlerInternals>(handler).executeEditor(editor, context);
}

function isAvailable(handler: EditPropertyLineCommandHandler, editor: Editor): boolean {
  const callback = handler.buildCommand().editorCheckCallback;
  if (!callback) {
    throw new Error('the command has no editor check callback');
  }
  return callback(true, editor, plainContext) === true;
}

function setup(): Setup {
  const getAssignedWidget = vi.fn((): null | string => null);
  const showNotice = vi.fn();
  const handler = new EditPropertyLineCommandHandler({
    app: castTo<App>({ metadataTypeManager: { getAssignedWidget } }),
    pluginNoticeComponent: castTo<PluginNoticeComponent>({ showNotice })
  });
  return { getAssignedWidget, handler, showNotice };
}

describe('EditPropertyLineCommandHandler', () => {
  beforeEach(() => {
    mockEditFieldsInPopover.mockReset();
    mockCreateAnchorFromSelection.mockClear();
  });

  it('should build the command with its id and name', () => {
    const { handler } = setup();
    expect(handler.buildCommand()).toMatchObject({ id: 'edit-property-line', name: 'Edit property line' });
  });

  it('should be available only on a top-level frontmatter line', () => {
    const { handler } = setup();
    expect(isAvailable(handler, createFakeEditor(1).editor)).toBe(true);
    expect(isAvailable(handler, createFakeEditor(3).editor)).toBe(true);
    expect(isAvailable(handler, createFakeEditor(0).editor)).toBe(false);
    expect(isAvailable(handler, createFakeEditor(4).editor)).toBe(false);
    expect(isAvailable(handler, createFakeEditor(6).editor)).toBe(false);
  });

  it('should be added to the editor menu', () => {
    const { handler } = setup();
    const shouldAdd = castTo<HandlerInternals>(handler)
      .shouldAddToEditorMenu(createFakeEditor(1).editor, plainContext);
    expect(shouldAdd).toBe(true);
  });

  it('should open the popover focused on the value and rewrite the line', async () => {
    const { handler } = setup();
    const fake = createFakeEditor(1);
    mockEditFieldsInPopover.mockResolvedValue({ key: 'title', value: 'a: b' });

    await execute(handler, fake.editor, plainContext);

    expect(mockEditFieldsInPopover).toHaveBeenCalledWith({
      anchor: { kind: 'anchor' },
      fields: [
        { defaultValue: 'title', key: 'key', name: 'Key' },
        { defaultValue: 'Old', key: 'value', name: 'Value' }
      ],
      focusedFieldKey: 'value'
    });
    expect(mockCreateAnchorFromSelection).toHaveBeenCalledWith(activeDocument);
    expect(fake.getText()).toBe(NOTE.replace('title: Old', 'title: "a: b"'));
    expect(fake.editor.replaceRange).toHaveBeenCalledTimes(1);
  });

  it('should anchor the popover in the view\'s own document', async () => {
    const { handler } = setup();
    const doc = castTo<Document>({ kind: 'pop-out document' });
    const view = castTo<MarkdownView>(Object.create(MarkdownView.prototype));
    Object.assign(view, { containerEl: { doc } });
    mockEditFieldsInPopover.mockResolvedValue(null);

    await execute(handler, createFakeEditor(1).editor, view);

    expect(mockCreateAnchorFromSelection).toHaveBeenCalledWith(doc);
  });

  it('should validate against the key\'s assigned type', async () => {
    const { getAssignedWidget, handler, showNotice } = setup();
    getAssignedWidget.mockReturnValue('number');
    const fake = createFakeEditor(2);
    mockEditFieldsInPopover.mockResolvedValue({ key: ' count ', value: 'many' });

    await execute(handler, fake.editor, plainContext);

    expect(getAssignedWidget).toHaveBeenCalledWith('count');
    expect(showNotice).toHaveBeenCalledWith('The property is a number, so its value must be a number.');
    expect(fake.getText()).toBe(NOTE);
  });

  it('should not look up a type for an empty key', async () => {
    const { getAssignedWidget, handler, showNotice } = setup();
    mockEditFieldsInPopover.mockResolvedValue({ key: '', value: 'x' });

    await execute(handler, createFakeEditor(1).editor, plainContext);

    expect(getAssignedWidget).not.toHaveBeenCalled();
    expect(showNotice).toHaveBeenCalledWith('The key cannot be empty.');
  });

  it('should write nothing when nothing changed or the popover was dismissed', async () => {
    const { handler, showNotice } = setup();
    const fake = createFakeEditor(1);

    mockEditFieldsInPopover.mockResolvedValue({ key: 'title', value: 'Old' });
    await execute(handler, fake.editor, plainContext);
    mockEditFieldsInPopover.mockResolvedValue(null);
    await execute(handler, fake.editor, plainContext);

    expect(fake.editor.replaceRange).not.toHaveBeenCalled();
    expect(showNotice).not.toHaveBeenCalled();
  });

  it('should explain that a multi-line value is not edited here', async () => {
    const { handler, showNotice } = setup();

    await execute(handler, createFakeEditor(3).editor, plainContext);

    expect(showNotice).toHaveBeenCalledWith(MULTI_LINE_VALUE_NOTICE);
    expect(mockEditFieldsInPopover).not.toHaveBeenCalled();
  });

  it('should do nothing off a property line', async () => {
    const { handler, showNotice } = setup();

    await execute(handler, createFakeEditor(6).editor, plainContext);

    expect(showNotice).not.toHaveBeenCalled();
    expect(mockEditFieldsInPopover).not.toHaveBeenCalled();
  });

  it('should write nothing when the line changed while the popover was open', async () => {
    const { handler, showNotice } = setup();
    const fake = createFakeEditor(1);
    mockEditFieldsInPopover.mockImplementation(async () => {
      // The popover is open while the note changes underneath it.
      await noopAsync();
      fake.setText(NOTE.replace('title: Old', 'title: Changed'));
      return { key: 'title', value: 'New' };
    });

    await execute(handler, fake.editor, plainContext);

    expect(showNotice).toHaveBeenCalledWith(LINE_CHANGED_NOTICE);
    expect(fake.editor.replaceRange).not.toHaveBeenCalled();
  });

  it('should write nothing when the note shrank while the popover was open', async () => {
    const { handler, showNotice } = setup();
    const fake = createFakeEditor(2);
    mockEditFieldsInPopover.mockImplementation(async () => {
      // The popover is open while the note changes underneath it.
      await noopAsync();
      fake.setText('---');
      return { key: 'count', value: '4' };
    });

    await execute(handler, fake.editor, plainContext);

    expect(showNotice).toHaveBeenCalledWith(LINE_CHANGED_NOTICE);
  });
});
