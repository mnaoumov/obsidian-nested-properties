import type {
  MultitextPropertyWidgetComponent,
  PropertyRenderContext,
  PropertyWidget
} from '@obsidian-typings/obsidian-public-latest';
import type {
  MarkdownView,
  TFile
} from 'obsidian';

import {
  ContextId,
  evalInObsidian
} from 'obsidian-integration-testing';
import { getTemporaryVault } from 'obsidian-integration-testing/vitest-global-setup-plugin';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it
} from 'vitest';

const vault = getTemporaryVault();

interface Context {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The setup assigns the note after creating the browser context.
  file: TFile;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The setup assigns the view after opening the note.
  markdownView: MarkdownView;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The setup attaches the native widget after creating the browser context.
  mixedListWidget: PropertyWidget;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The setup attaches the native widget after creating the browser context.
  objectWidget: PropertyWidget;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The setup attaches the native widget after creating the browser context.
  simpleListWidget: PropertyWidget<MultitextPropertyWidgetComponent>;
}

const contextId = new ContextId<Context>();

beforeEach(() => {
  vault.populate({
    'test.md': `---
simpleList:
  - a
  - b
  - c
object:
  d: e
  f: g
mixedList:
  - h
  - i
  - j: 1
    k: 2
versions:
  - name: v1
    released: "2020"
  - name: v2
    released: "2021"
---
`
  });
});

beforeAll(async () => {
  vault.populate({
    'test.md': ''
  });
  await evalInObsidian({
    callback: async ({ app, context }) => {
      const listWidget = app.metadataTypeManager.registeredTypeWidgets['list'];
      if (!listWidget) {
        throw new Error('Mixed list widget is not registered');
      }
      const objectWidget = app.metadataTypeManager.registeredTypeWidgets['object'];
      if (!objectWidget) {
        throw new Error('Object widget is not registered');
      }
      const file = app.vault.getFileByPath('test.md');
      if (!file) {
        throw new Error('File is not found');
      }
      context.simpleListWidget = app.metadataTypeManager.registeredTypeWidgets.multitext;
      context.mixedListWidget = listWidget;
      context.objectWidget = objectWidget;
      context.file = file;
      await app.workspace.getLeaf(true).openFile(file);
      context.markdownView = app.workspace.getActiveFileView() as MarkdownView;
    },
    contextId,
    vaultPath: vault.path
  });
});

afterAll(async () => {
  await contextId.dispose();
});

describe('widget rendering integration', () => {
  it('should not loop when mixed list widget receives null value', async () => {
    const onChangeCallCount = await evalInObsidian({
      callback: ({ app, context: { mixedListWidget } }) => {
        // eslint-disable-next-line no-shadow -- Executed in different processes.
        let onChangeCallCount = 0;
        const el = createDiv();
        function noop(): void {
          /*
          No-op
          */
        }
        const context = {
          app,
          blur: noop,
          key: 'testList',
          onChange: (): void => {
            onChangeCallCount++;
          },
          sourcePath: 'test.md'
        };

        mixedListWidget.render(el, null, context);

        return onChangeCallCount;
      },
      contextId,
      vaultPath: vault.path
    });

    expect(onChangeCallCount).toBe(0);
  });

  it('should not loop when object widget receives null value', async () => {
    const onChangeCallCount = await evalInObsidian({
      callback: ({ app, context: { mixedListWidget } }) => {
        function noop(): void {
          /*
          No-op
          */
        }
        // eslint-disable-next-line no-shadow -- Executed in different processes.
        let onChangeCallCount = 0;
        const el = createDiv();
        const context = {
          app,
          blur: noop,
          key: 'testObj',
          onChange: (): void => {
            onChangeCallCount++;
          },
          sourcePath: 'test.md'
        };

        mixedListWidget.render(el, null, context);

        return onChangeCallCount;
      },
      contextId,
      vaultPath: vault.path
    });

    expect(onChangeCallCount).toBe(0);
  });
});

describe('frontmatter editing integration', () => {
  it('should not break when typing a new property name', { retry: 3 }, async () => {
    const contentAfterWait = await evalInObsidian({
      callback: async ({ context: { markdownView } }) => {
        const editor = markdownView.editor;

        editor.setCursor({ ch: 0, line: 1 });
        editor.replaceRange('newList:\n', { ch: 0, line: 1 });

        await sleep(500);

        return editor.getValue();
      },
      contextId,
      vaultPath: vault.path
    });

    expect(contentAfterWait).toContain('newList:');
  });
});

describe('type inference integration', () => {
  it('should infer simple array as list, not mixed list', async () => {
    const { expectedType, inferredType } = await evalInObsidian({
      callback: ({ context: { markdownView } }) => {
        const listEntry = markdownView.metadataEditor.rendered.find(
          (r) => r.entry.key === 'simpleList'
        );

        return {
          expectedType: listEntry?.typeInfo.expected.type,
          inferredType: listEntry?.typeInfo.inferred.type
        };
      },
      contextId,
      vaultPath: vault.path
    });

    expect(inferredType).toBe('multitext');
    expect(expectedType).toBe('multitext');
  });
});

describe('multitext validate patch integration', () => {
  it('should accept simple non-string primitive array', async () => {
    const isValid = await evalInObsidian({
      callback: ({ context: { simpleListWidget } }) => {
        return simpleListWidget.validate([1, 2, 3]);
      },
      contextId,
      vaultPath: vault.path
    });

    expect(isValid).toBe(true);
  });
});

describe('nested property type persistence integration', () => {
  afterEach(async () => {
    await evalInObsidian({
      callback: async ({ app }) => {
        await app.metadataTypeManager.unsetType('object.d');
        await app.metadataTypeManager.unsetType('versions.released');
      },
      contextId,
      vaultPath: vault.path
    });
  });

  it('persists a nested type (including reserved `tags`) under its dotted key', async () => {
    const assignedType = await evalInObsidian({
      callback: async ({ app }) => {
        await app.metadataTypeManager.setUserType('object.d', 'tags');
        return app.metadataTypeManager.getAssignedWidget('object.d');
      },
      contextId,
      vaultPath: vault.path
    });

    expect(assignedType).toBe('tags');
  });

  it('renders a nested scalar with its persisted (assigned) type', { retry: 3 }, async () => {
    const propertyType = await evalInObsidian({
      callback: async ({ app, context: { markdownView } }) => {
        await app.metadataTypeManager.setUserType('object.d', 'number');
        const data = markdownView.metadataEditor.serialize();
        markdownView.metadataEditor.synchronize({});
        markdownView.metadataEditor.synchronize(data);
        await sleep(500);

        for (const valueEl of markdownView.containerEl.querySelectorAll<HTMLElement>(':scope .nested-properties-container > .metadata-property > .metadata-property-value')) {
          const keyInput = valueEl.parentElement?.querySelector(':scope .metadata-property-key > .metadata-property-key-input');
          if (keyInput instanceof HTMLInputElement && keyInput.value === 'd') {
            return valueEl.dataset['propertyType'];
          }
        }
        return null;
      },
      contextId,
      vaultPath: vault.path
    });

    expect(propertyType).toBe('number');
  });

  it('applies a collapsed per-field type to every array item', { retry: 3 }, async () => {
    const propertyTypes = await evalInObsidian({
      callback: async ({ app, context: { markdownView } }) => {
        await app.metadataTypeManager.setUserType('versions.released', 'number');
        const data = markdownView.metadataEditor.serialize();
        markdownView.metadataEditor.synchronize({});
        markdownView.metadataEditor.synchronize(data);
        await sleep(500);

        const types: (null | string)[] = [];
        for (const valueEl of markdownView.containerEl.querySelectorAll<HTMLElement>(':scope .nested-properties-container > .metadata-property > .metadata-property-value')) {
          const keyInput = valueEl.parentElement?.querySelector(':scope .metadata-property-key > .metadata-property-key-input');
          if (keyInput instanceof HTMLInputElement && keyInput.value === 'released') {
            types.push(valueEl.dataset['propertyType'] ?? null);
          }
        }
        return types;
      },
      contextId,
      vaultPath: vault.path
    });

    expect(propertyTypes).toHaveLength(2);
    expect(propertyTypes.every((propertyType) => propertyType === 'number')).toBe(true);
  });
});

describe('nested value preservation integration (issue #7)', () => {
  // Patch the real `text` widget to capture the render context handed to each nested scalar, so the
  // test can drive an in-place value edit through the REAL renderer (`renderComplexWidget` clone +
  // `renderObject`/`renderArray` in-place mutation) without re-rendering — exactly the sequence
  // Obsidian performs for a scalar edit, which is what issue #7 regressed.
  it('preserves a sibling scalar value across a later in-place edit', { retry: 3 }, async () => {
    const result = await evalInObsidian({
      callback: ({ app, context: { objectWidget } }) => {
        const container = createDiv();
        activeDocument.body.append(container);

        const textWidget = app.metadataTypeManager.registeredTypeWidgets.text;
        const originalRender = textWidget.render;
        const capturedCtxs: PropertyRenderContext[] = [];
        textWidget.render = (el, value, context): ReturnType<typeof originalRender> => {
          capturedCtxs.push(context);
          return originalRender.call(textWidget, el, value, context);
        };

        let current: unknown = { a: '1', b: '2' };
        try {
          objectWidget.render(container, current, {
            app,
            blur: () => undefined,
            key: 'obj',
            onChange: (value) => {
              current = value;
            },
            sourcePath: 'test.md'
          });

          // Two sibling scalars render via the real text widget; fill them in place (no re-render).
          capturedCtxs[0]?.onChange('A');
          capturedCtxs[1]?.onChange('B');
        } finally {
          textWidget.render = originalRender;
          container.remove();
        }

        return current;
      },
      contextId,
      vaultPath: vault.path
    });

    // Without the shared-mutable-model fix, filling `b` would spread a stale `a: '1'`.
    expect(result).toEqual({ a: 'A', b: 'B' });
  });

  it('preserves existing nested object values when a new property is added', { retry: 3 }, async () => {
    const result = await evalInObsidian({
      callback: ({ app, context: { objectWidget } }) => {
        const container = createDiv();
        activeDocument.body.append(container);

        const textWidget = app.metadataTypeManager.registeredTypeWidgets.text;
        const originalRender = textWidget.render;
        const capturedCtxs: PropertyRenderContext[] = [];
        textWidget.render = (el, value, context): ReturnType<typeof originalRender> => {
          capturedCtxs.push(context);
          return originalRender.call(textWidget, el, value, context);
        };

        let current: unknown = { nested: { a: '1', b: '2' } };
        try {
          objectWidget.render(container, current, {
            app,
            blur: () => undefined,
            key: 'obj',
            onChange: (value) => {
              current = value;
            },
            sourcePath: 'test.md'
          });

          // Edit a nested scalar in place (this does NOT re-render the object widget).
          capturedCtxs[0]?.onChange('A');

          // Structural change: add a new key to the ROOT object via the real Add-property button.
          const rootContainer = container.querySelector('.nested-properties-container');
          const addButton = rootContainer?.querySelector(':scope > .nested-properties-add-property');
          if (!(addButton instanceof HTMLElement)) {
            throw new TypeError('Root add-property button not found');
          }
          addButton.click();
          const input = addButton.querySelector('input');
          if (!(input instanceof HTMLInputElement)) {
            throw new TypeError('Add-property input not found');
          }
          input.value = 'c';
          /*
           * Deliberately an untrusted dispatch rather than the trusted `pressKey`. The listener under
           * test is the plugin's own (`nested-property-renderer.ts`, `input.addEventListener('keydown')`)
           * and checks nothing but `ke.key`, so a dispatched event exercises it exactly as a real one
           * would — there is no `isTrusted` gate anywhere on this path.
           *
           * The widget is also rendered into a scratch container and driven synchronously, so a trusted
           * key press would mean making this probe async and making it depend on real DOM focus landing
           * in a container Obsidian's own UI may be covering. That is fidelity spent for nothing.
           */
          // eslint-disable-next-line obsidian-dev-toolkit/no-untrusted-input-events -- The listener under test is the plugin's own keydown handler, which reads only `ke.key` and has no `isTrusted` gate.
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        } finally {
          textWidget.render = originalRender;
          container.remove();
        }

        return current;
      },
      contextId,
      vaultPath: vault.path
    });

    // The pre-existing nested values survive the structural add; the new key is present.
    expect(result).toMatchObject({ c: '', nested: { a: 'A', b: '2' } });
  });
});
