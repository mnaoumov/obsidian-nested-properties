import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type {
  App,
  Editor,
  MarkdownFileInfo
} from 'obsidian';

import { EditorCommandHandler } from '@mnaoumov/obsidian-lib/command-handlers/editor-command-handler';
import { editFieldsInPopover } from '@mnaoumov/obsidian-lib/popovers/field-popover';
import { createAnchorFromSelection } from '@mnaoumov/obsidian-lib/popovers/popover-anchor';
import { MarkdownView } from 'obsidian';

import {
  buildPropertyLineEdit,
  readPropertyLine
} from './property-line.ts';

/**
 * Parameters for constructing an {@link EditPropertyLineCommandHandler}.
 */
export interface EditPropertyLineCommandHandlerConstructorParams {
  /**
   * The Obsidian app instance.
   */
  readonly app: App;

  /**
   * The plugin notice component, used to surface user-facing notices.
   */
  readonly pluginNoticeComponent: PluginNoticeComponent;
}

/**
 * The notice shown when the line's value does not fit on one line.
 */
export const MULTI_LINE_VALUE_NOTICE = 'Edit property line edits only one-line values. Edit a list or a nested property in the Properties view.';

/**
 * The notice shown when the line changed while the popover was open.
 */
export const LINE_CHANGED_NOTICE = 'The property line changed while it was being edited, so nothing was written.';

/**
 * The `Edit property line` command: a key/value popover for the top-level frontmatter line at the caret, with the
 * focus on the value.
 */
export class EditPropertyLineCommandHandler extends EditorCommandHandler {
  private readonly app: App;
  private readonly pluginNoticeComponent: PluginNoticeComponent;

  /**
   * Creates the command handler.
   *
   * @param params - The parameters for the handler.
   */
  public constructor(params: EditPropertyLineCommandHandlerConstructorParams) {
    super({
      icon: 'pencil',
      id: 'edit-property-line',
      name: 'Edit property line'
    });
    this.app = params.app;
    this.pluginNoticeComponent = params.pluginNoticeComponent;
  }

  protected override canExecuteEditor(editor: Editor, context: MarkdownFileInfo): boolean {
    return super.canExecuteEditor(editor, context) && readPropertyLine(editor, editor.getCursor().line) !== null;
  }

  protected override async executeEditor(editor: Editor, context: MarkdownFileInfo): Promise<void> {
    const lineIndex = editor.getCursor().line;
    const propertyLine = readPropertyLine(editor, lineIndex);
    if (!propertyLine) {
      return;
    }

    if (propertyLine.kind === 'unsupported') {
      this.pluginNoticeComponent.showNotice(MULTI_LINE_VALUE_NOTICE);
      return;
    }

    // The document is taken from the view so a pop-out window anchors the popover in its own window.
    const doc = context instanceof MarkdownView ? context.containerEl.doc : activeDocument;
    const values = await editFieldsInPopover({
      anchor: createAnchorFromSelection(doc),
      fields: [
        { defaultValue: propertyLine.key, key: 'key', name: 'Key' },
        { defaultValue: propertyLine.valueText, key: 'value', name: 'Value' }
      ],
      focusedFieldKey: 'value'
    });
    if (!values) {
      return;
    }

    if (lineIndex >= editor.lineCount() || editor.getLine(lineIndex) !== propertyLine.line) {
      this.pluginNoticeComponent.showNotice(LINE_CHANGED_NOTICE);
      return;
    }

    const newKey = values.key.trim();
    const result = buildPropertyLineEdit({
      newKey,
      newValueText: values.value,
      propertyLine,
      typeName: newKey ? this.app.metadataTypeManager.getAssignedWidget(newKey) : null
    });

    if (result.kind === 'error') {
      this.pluginNoticeComponent.showNotice(result.error);
    } else if (result.kind === 'write') {
      // One `replaceRange` is one undo step, and it touches only this line.
      editor.replaceRange(result.line, { ch: 0, line: lineIndex }, { ch: propertyLine.line.length, line: lineIndex });
    }
  }

  protected override shouldAddToEditorMenu(editor: Editor, context: MarkdownFileInfo): boolean {
    super.shouldAddToEditorMenu(editor, context);
    return true;
  }
}
