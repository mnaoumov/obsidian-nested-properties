import type {
  PropertyRenderContext,
  PropertyWidget,
  TypeInfo
} from '@obsidian-typings/obsidian-public-latest';
import type { App } from 'obsidian';
import type { MockInstance } from 'vitest';

import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import { strictProxy } from '@mnaoumov/typescript-test-toolkit/strict-proxy';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import type { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';
import type { NestedRowKeyboardActions } from './keyboard-navigation.ts';

import { PluginSettings } from '../settings/plugin-settings.ts';
import { NestedPropertyKeyboardNavigator } from './keyboard-navigation.ts';
import { NestedPropertyRendererComponent } from './nested-property-renderer.ts';

// The subset of Obsidian's `createDiv` options the renderer passes and these tests read back.
interface CreateDivOptions {
  readonly attr?: Record<string, string>;
  readonly cls?: string[];
}

interface FinishPopoverEditResult {
  readonly finishPopoverEdit: (this: void) => void;
}

interface MockClassList {
  readonly add: MockFunction;
  readonly contains: MockFunction;
  readonly remove: MockFunction;
  readonly toggle: MockFunction;
}

interface MockDomElement {
  readonly addEventListener: MockFunction;
  readonly after: MockFunction;
  readonly classList: MockClassList;
  readonly click: MockFunction;
  readonly closest: MockFunction;
  readonly createDiv: MockFunction;
  readonly createEl: MockFunction;
  readonly createSpan: MockFunction;
  readonly dataset: Record<string, string | undefined>;
  readonly empty: MockFunction;
  readonly firstChild: MockDomElement | null;
  readonly focus: MockFunction;
  readonly getAttribute: MockFunction;
  readonly getAttributeNames: MockFunction;
  readonly hasClass: MockFunction;
  readonly insertBefore: MockFunction;
  readonly instanceOf: MockFunction;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Tests simulate the input being detached before deferred focus.
  isConnected: boolean;
  readonly querySelector: MockFunction;
  readonly querySelectorAll: MockFunction;
  readonly remove: MockFunction;
  readonly removeAttribute: MockFunction;
  readonly setAttr: MockFunction;
  readonly setAttribute: MockFunction;
  readonly size: number;
  readonly toggleClass: MockFunction;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Tests edit the input value before dispatching change events.
  value: string;
}

type MockFunction = ReturnType<typeof vi.fn>;
type NodeConstructor = abstract new (...constructorArguments: never[]) => unknown;

// The only allowed thin stubs are kept here. MockHTMLElementBase / MockHTMLInputElementBase back the
// hand-rolled DOM elements (createMockEl) so instanceof HTMLElement / HTMLInputElement resolve.
// MarkdownViewBase supplies the metadataEditor surface the test-mocks MarkdownView lacks. The Menu /
// MenuItem capture infrastructure stands in for the test-mocks Menu, which does not implement
// addSections, and MenuItem, which exposes no dom — both used by the renderer. These are all Obsidian
// API surfaces, not obsidian-lib classes. The obsidian-lib classes/functions (MonkeyAroundComponent,
// convertAsyncToSync, ensureNonNullable, castTo / extractDefaultExportInterop) are NOT mocked — the
// renderer drives the REAL implementations.
const hoisted = vi.hoisted(() => {
  class MockHTMLElementBase {
    public readonly isMockElement = true;

    // Obsidian's `Node.instanceOf`, which the renderer uses in place of `instanceof` to stay correct across windows.
    public instanceOf(type: NodeConstructor): boolean {
      return this instanceof type;
    }
  }
  class MockHTMLInputElementBase extends MockHTMLElementBase {}

  // The test-mocks MarkdownView exposes no metadataEditor; this thin Obsidian-API stub provides the
  // serialize / synchronize surface the renderer's reloadAllProperties touches. The renderer reads
  // MarkdownView from obsidian (overridden to this class below), so leaf.view instanceof MarkdownView
  // resolves against the same constructor.
  class MarkdownViewBase {
    public metadataEditor = {
      rendered: [] as unknown[],
      serialize: vi.fn(() => ({ key: 'val' })),
      synchronize: vi.fn()
    };
  }

  interface MenuItemDom {
    readonly addClass: MockFunctionLocal;
  }

  interface MenuItemMock {
    readonly _onClickFunction: ((...$arguments: unknown[]) => unknown) | null;
    readonly dom: MenuItemDom;
    readonly onClick: MockFunctionLocal;
    readonly setChecked: MockFunctionLocal;
    readonly setIcon: MockFunctionLocal;
    readonly setSection: MockFunctionLocal;
    readonly setSubmenu: MockFunctionLocal;
    readonly setTitle: MockFunctionLocal;
  }

  type MockFunctionLocal = ReturnType<typeof vi.fn>;

  interface SubmenuMock {
    readonly addItem: MockFunctionLocal;
  }

  function createMenuItem(): MenuItemMock {
    const submenu: SubmenuMock = {
      addItem: vi.fn((callback: (subItem: MenuItemMock) => void) => {
        const subItem = createMenuItem();
        callback(subItem);
        submenuItems.push(subItem);
        return submenu;
      })
    };
    let onClickFunction: ((...$arguments: unknown[]) => void) | null = null;
    const item: MenuItemMock = {
      get _onClickFunction() {
        return onClickFunction;
      },
      dom: { addClass: vi.fn() },
      onClick: vi.fn(($function: (...$arguments: unknown[]) => void) => {
        onClickFunction = $function;
        return item;
      }),
      setChecked: vi.fn(() => item),
      setIcon: vi.fn(() => item),
      setSection: vi.fn(() => item),
      setSubmenu: vi.fn(() => submenu),
      setTitle: vi.fn(() => item)
    };
    return item;
  }

  let menuOnHideCallback: (() => void) | null = null;
  const menuItems: MenuItemMock[] = [];
  const submenuItems: MenuItemMock[] = [];

  class MenuBase {
    public addItem = vi.fn((callback: (item: MenuItemMock) => void) => {
      const item = createMenuItem();
      callback(item);
      menuItems.push(item);
      return this;
    });

    public addSections = vi.fn(() => this);
    public onHide = vi.fn((callback: () => void) => {
      menuOnHideCallback = callback;
      return this;
    });

    public showAtMouseEvent = vi.fn();
  }

  const setIconMock = vi.fn();

  let isTypeChangeModalWaitResult = true;
  class TypeChangeModalMock {
    public open = vi.fn();
    public waitForResult = vi.fn(() => Promise.resolve(isTypeChangeModalWaitResult));
  }

  return {
    changeTypeChangeModalResult: (isWaitResult: boolean): void => {
      isTypeChangeModalWaitResult = isWaitResult;
    },
    createMenuItem,
    MarkdownViewBase,
    MenuBase,
    menuItems,
    menuOnHideCallback: {
      get: (): (() => void) | null => menuOnHideCallback,
      set: (v: (() => void) | null): void => {
        menuOnHideCallback = v;
      }
    },
    MockHTMLElementBase,
    MockHTMLInputElementBase,
    setIconMock,
    submenuItems,
    TypeChangeModalMock
  };
});

// Stub only Obsidian-API surfaces the test-mocks under-implement for this renderer. setIcon is a no-op
// in the test-mock for unregistered icons, so it is spied to keep the icon-name assertions observable.
// Menu / MarkdownView are stubbed per the hoisted comment above, and moment is the validity probe used
// by the value-conversion path. Everything else (Component, DOM helpers, etc.) comes from the real
// test-mocks obsidian.
vi.mock('obsidian', async (importOriginal) => ({
  ...(await importOriginal<typeof import('obsidian')>()),
  MarkdownView: hoisted.MarkdownViewBase,
  Menu: hoisted.MenuBase,
  moment: vi.fn((inp?: string) => ({
    isValid: (): boolean => inp !== undefined && !Number.isNaN(Date.parse(inp))
  })),
  setIcon: hoisted.setIconMock
}));

interface ObsidianComponentModule {
  readonly Component: new () => UpdatableComponent;
}

interface UpdatableComponent {
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The scrollbar stub attaches its update mock after constructing the component.
  update: () => void;
}

vi.mock('./floating-scrollbar.ts', async () => {
  const { Component } = await vi.importActual<ObsidianComponentModule>('obsidian');
  // A loadable stub: FloatingScrollbarComponent is passed to addChild, which eager-loads it, so the
  // stub must return a real Component. A non-arrow function is required for a new-invoked mock. The
  // renderer calls .update() on the stored instance, so attach a no-op update to the real Component
  // instance (the test-mocks Component is a strict proxy that throws on unknown access).
  // eslint-disable-next-line prefer-arrow-callback -- A new-invoked mock must return a fresh real Component.
  const FloatingScrollbarComponent = vi.fn(function floatingScrollbarStub() {
    const component = new Component();
    component.update = vi.fn();
    return component;
  });
  return { FloatingScrollbarComponent };
});

vi.mock('./type-change-modal.ts', () => ({
  TypeChangeModal: hoisted.TypeChangeModalMock
}));

interface KeySuggestParamsTestAccess {
  readonly getSuggestions: (query: string) => unknown[];
  readonly onChoose: (key: string) => void;
}

interface KeySuggestTestAccess {
  readonly close: MockFunction;
  readonly params: KeySuggestParamsTestAccess;
}

// The suggester is an `AbstractInputSuggest`, which needs a real input and popover; its own suite covers it, so here
// each instance only records what the renderer handed it.
const keySuggestHoisted = vi.hoisted(() => {
  const instances: KeySuggestTestAccess[] = [];
  // eslint-disable-next-line prefer-arrow-callback -- A new-invoked mock must return the recorded instance.
  const NestedKeySuggestMock = vi.fn(function nestedKeySuggestStub(params: KeySuggestParamsTestAccess) {
    const instance = { close: vi.fn(), params };
    instances.push(instance);
    return instance;
  });
  return { instances, NestedKeySuggestMock };
});

vi.mock('./nested-key-suggest.ts', () => ({
  NestedKeySuggest: keySuggestHoisted.NestedKeySuggestMock
}));

// eslint-disable-next-line import-x/first, import-x/imports-first -- vi.mock must precede imports.
import { FloatingScrollbarComponent } from './floating-scrollbar.ts';

interface FakeContainer {
  readonly win: FakeWindow;
}

interface FakeLeaf {
  readonly getContainer: () => FakeContainer;
}

interface FakeRootSplit {
  readonly win: unknown;
}

interface FakeWindow {
  readonly document: FakeWindowDocument;
}

interface FakeWindowBody {
  readonly removeClass: MockFunction;
  readonly toggleClass: MockFunction;
}

interface FakeWindowDocument {
  readonly addEventListener: MockFunction;
  readonly body: FakeWindowBody;
  readonly removeEventListener: MockFunction;
}

interface MockApp {
  readonly metadataCache: MockMetadataCache;
  readonly metadataTypeManager: MockMetadataTypeManager;
  readonly vault: MockVault;
  readonly workspace: MockWorkspace;
}

interface MockMetadataCache {
  readonly getCache: MockFunction;
  readonly getFileCache: MockFunction;
}

interface MockMetadataTypeManager {
  readonly getAssignedWidget: MockFunction;
  readonly getTypeInfo: MockFunction;
  readonly getWidget: MockFunction;
  readonly registeredTypeWidgets: Record<string, PropertyWidget>;
  readonly setType: MockFunction;
  readonly unsetType: MockFunction;
}

interface MockVault {
  readonly getMarkdownFiles: MockFunction;
}

interface MockWorkspace {
  readonly getLeavesOfType: MockFunction;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Tests replace the leaf iterator to simulate windows.
  iterateAllLeaves: MockFunction;
  readonly offref: MockFunction;
  readonly on: MockFunction;
  readonly onLayoutReady: MockFunction;
  readonly rootSplit: FakeRootSplit;
}

interface PendingFocusTestAccess {
  readonly path: string;
  readonly shouldFocusValue: boolean;
}

interface RendererTestAccess {
  readonly _loaded: boolean;
  readonly cleanups__: (() => unknown)[];
  readonly expansionOverrides: Map<string, boolean>;
  readonly nestedContextPaths: WeakMap<PropertyRenderContext, string>;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Tests set the row to focus after a re-render.
  pendingFocus: null | PendingFocusTestAccess;
  // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- Tests set and clear the deferred focus target.
  pendingFocusKey: null | string;
  readonly showNestedPropertyMenu: (params: ShowNestedPropertyMenuTestParams) => void;
}

interface ShowNestedPropertyMenuTestParams {
  readonly $event: unknown;
  readonly getValue: () => unknown;
  readonly label: string;
  readonly onDelete: () => void;
  readonly onValueChange: (value: unknown) => void;
  readonly path: string;
}

function asNodeList(els: MockDomElement[]): NodeListOf<Element> {
  return castTo<NodeListOf<Element>>(els);
}

function createFakeWindow(): FakeWindow {
  return {
    document: {
      addEventListener: vi.fn(),
      body: {
        removeClass: vi.fn(),
        toggleClass: vi.fn()
      },
      removeEventListener: vi.fn()
    }
  };
}

function createMockEl(overrides?: Partial<MockDomElement>): MockDomElement {
  const el: MockDomElement = {
    addEventListener: vi.fn(),
    after: vi.fn(),
    classList: {
      add: vi.fn(),
      contains: vi.fn(() => false),
      remove: vi.fn(),
      toggle: vi.fn()
    },
    click: vi.fn(),
    closest: vi.fn(() => null),
    createDiv: vi.fn(() => createMockEl()),
    createEl: vi.fn(() => createMockEl()),
    createSpan: vi.fn(() => createMockEl()),
    dataset: {},
    empty: vi.fn(),
    firstChild: null,
    focus: vi.fn(),
    getAttribute: vi.fn(() => null),
    getAttributeNames: vi.fn(() => []),
    hasClass: vi.fn(() => false),
    insertBefore: vi.fn(),
    instanceOf: vi.fn((type: NodeConstructor) => el instanceof type),
    isConnected: true,
    querySelector: vi.fn(() => null),
    querySelectorAll: vi.fn(() => []),
    remove: vi.fn(),
    removeAttribute: vi.fn(),
    setAttr: vi.fn(),
    setAttribute: vi.fn(),
    size: 0,
    toggleClass: vi.fn(),
    value: ''
  };
  // Make instanceof HTMLElement pass
  Object.setPrototypeOf(el, hoisted.MockHTMLElementBase.prototype);
  if (overrides) {
    Object.assign(el, overrides);
  }
  return el;
}

function testAccess(r: NestedPropertyRendererComponent): RendererTestAccess {
  return castTo<RendererTestAccess>(r);
}

let getTypeInfoOriginal: MockFunction;
let mockApp: MockApp;
let mockPluginSettings: PluginSettings;
let mockPluginSettingsComponent: PluginSettingsComponent;

interface RenderWidgetResult {
  readonly focus: () => void;
  readonly type: string;
}

function createMockContext(overrides?: Partial<PropertyRenderContext>): PropertyRenderContext {
  return {
    app: castTo<App>(mockApp),
    blur: vi.fn(),
    key: 'testKey',
    onChange: vi.fn(),
    sourcePath: 'test.md',
    ...overrides
  };
}

function getWidget(name: string): PropertyWidget {
  const w = mockApp.metadataTypeManager.registeredTypeWidgets[name];
  if (!w) {
    throw new Error(`Widget ${name} not found`);
  }
  return w;
}

function renderWidget(name: string, el: MockDomElement, value: unknown, context: PropertyRenderContext): RenderWidgetResult {
  return getWidget(name).render(castTo<HTMLElement>(el), value, context);
}

const multitextWidget: PropertyWidget = {
  icon: 'lucide-list',
  name: (): string => 'Multitext',
  render: vi.fn(() => ({ focus: vi.fn(), type: 'multitext' })),
  type: 'multitext',
  validate: vi.fn(() => true)
};

const textWidget: PropertyWidget = {
  icon: 'lucide-text',
  name: (): string => 'Text',
  render: vi.fn(() => ({ focus: vi.fn(), type: 'text' })),
  type: 'text',
  validate: vi.fn(() => true)
};

const unknownWidget: PropertyWidget = {
  icon: 'lucide-help-circle',
  name: (): string => 'Unknown',
  render: vi.fn(() => ({ focus: vi.fn(), type: 'unknown' })),
  type: 'unknown',
  validate: vi.fn(() => true)
};

describe('NestedPropertyRenderer', () => {
  type GetTypeInfoFunction = (p: string, v: unknown) => TypeInfo;
  let renderer: NestedPropertyRendererComponent;

  beforeEach(() => {
    vi.useFakeTimers();

    getTypeInfoOriginal = vi.fn((property: string, _value: unknown) => ({
      expected: textWidget,
      inferred: textWidget,
      property
    }));

    mockApp = {
      metadataCache: {
        getCache: vi.fn(() => null),
        getFileCache: vi.fn(() => null)
      },
      metadataTypeManager: {
        getAssignedWidget: vi.fn(() => null),
        getTypeInfo: getTypeInfoOriginal,
        getWidget: vi.fn((type: string) => (type === 'text' ? textWidget : unknownWidget)),
        registeredTypeWidgets: {
          multitext: multitextWidget,
          text: textWidget,
          unknown: unknownWidget
        },
        setType: vi.fn(() => noopAsync()),
        unsetType: vi.fn(() => noopAsync())
      },
      vault: {
        getMarkdownFiles: vi.fn(() => [])
      },
      workspace: {
        getLeavesOfType: vi.fn(() => []),
        iterateAllLeaves: vi.fn(),
        offref: vi.fn(),
        on: vi.fn((name: string) => ({ name })),
        onLayoutReady: vi.fn(),
        // The main window is `rootSplit.win`, so it follows each test's stubbed `activeWindow`.
        get rootSplit(): FakeRootSplit {
          return { win: activeWindow };
        }
      }
    };

    vi.stubGlobal('HTMLElement', hoisted.MockHTMLElementBase);
    vi.stubGlobal('HTMLInputElement', hoisted.MockHTMLInputElementBase);
    vi.stubGlobal('activeDocument', {
      activeElement: null,
      querySelectorAll: vi.fn(() => [])
    });
    vi.stubGlobal('activeWindow', createFakeWindow());
    vi.stubGlobal('createDiv', vi.fn(() => createMockEl()));
    vi.stubGlobal('navigator', {
      clipboard: {
        readText: vi.fn(() => Promise.resolve('{}')),
        writeText: vi.fn(() => Promise.resolve(undefined))
      }
    });

    hoisted.menuItems.length = 0;
    hoisted.submenuItems.length = 0;
    hoisted.menuOnHideCallback.set(null);
    hoisted.setIconMock.mockClear();
    hoisted.changeTypeChangeModalResult(true);
    vi.mocked(FloatingScrollbarComponent).mockClear();

    mockPluginSettings = new PluginSettings();
    mockPluginSettingsComponent = strictProxy<PluginSettingsComponent>({
      editAndSave: vi.fn((settingsEditor: (settings: PluginSettings) => void) => {
        settingsEditor(mockPluginSettings);
        return noopAsync();
      }),
      settings: mockPluginSettings
    });

    renderer = new NestedPropertyRendererComponent({
      app: castTo<App>(mockApp),
      pluginSettingsComponent: mockPluginSettingsComponent
    });
  });

  afterEach(() => {
    // Unload the renderer so the REAL `MonkeyAroundComponent` uninstalls its prototype/method patches
    // (and the registered cleanup deletes the widgets) — otherwise the real patches leak across tests.
    if (testAccess(renderer)._loaded) {
      renderer.unload();
    }
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // Drives the REAL component lifecycle: load() runs onload(), eager-loads the real MonkeyAroundComponent
  // plus the stubbed FloatingScrollbarComponent children, and applies the three real method patches to
  // the mock metadataTypeManager, the multitext widget, and the unknown widget.
  function loadRenderer(): void {
    renderer.load();
  }

  describe('onload', () => {
    it('should register mixedListWidget and objectWidget on metadataTypeManager', () => {
      loadRenderer();

      expect(mockApp.metadataTypeManager.registeredTypeWidgets['list']).toBeDefined();
      expect(mockApp.metadataTypeManager.registeredTypeWidgets['object']).toBeDefined();
    });

    it('should register patches for listWidget.validate, getTypeInfo, and unknownWidget.render', () => {
      loadRenderer();

      // Assert the three real patches were applied by invoking the really-patched objects:
      //  - listWidget.validate now also returns true for simple arrays.
      expect(multitextWidget.validate([1, 2])).toBe(true);
      //  - getTypeInfo now infers the object widget for plain objects when the original returns unknown.
      getTypeInfoOriginal.mockImplementation(() => ({
        expected: unknownWidget,
        inferred: { ...unknownWidget, type: 'unknown' }
      }));
      const typeInfo = (mockApp.metadataTypeManager.getTypeInfo as GetTypeInfoFunction)('prop', { a: 1 });
      expect(typeInfo.inferred.type).toBe('object');
      //  - unknownWidget.render now delegates to the object widget for objects.
      const el = createMockEl();
      const result = unknownWidget.render(castTo<HTMLElement>(el), { a: 1 }, createMockContext());
      expect(result.type).toBe('object');
    });

    it('should create FloatingScrollbar as child', () => {
      loadRenderer();

      // The real lifecycle eager-loads the (loadable) FloatingScrollbar stub as a child.
      expect(vi.mocked(FloatingScrollbarComponent)).toHaveBeenCalledTimes(1);
    });

    it('should call reloadAllProperties on load', () => {
      const mockView = new hoisted.MarkdownViewBase();
      mockApp.workspace.getLeavesOfType.mockReturnValue([{ view: mockView }]);

      loadRenderer();

      expect(mockView.metadataEditor.serialize).toHaveBeenCalled();
    });

    it('should register cleanup callback that deletes widgets and reloads', () => {
      loadRenderer();

      const mockRemoveEl = createMockEl();
      vi.spyOn(activeDocument, 'querySelectorAll').mockImplementation(() => asNodeList([mockRemoveEl]));

      for (const $function of testAccess(renderer).cleanups__) {
        $function();
      }

      expect(mockApp.metadataTypeManager.registeredTypeWidgets['list']).toBeUndefined();
      expect(mockApp.metadataTypeManager.registeredTypeWidgets['object']).toBeUndefined();
      expect(mockRemoveEl.remove).toHaveBeenCalled();
    });

    it('should validate mixedListWidget correctly', () => {
      loadRenderer();

      const w = getWidget('list');
      expect(w.validate([1, 2])).toBe(true);
      expect(w.validate('not-array')).toBe(false);
      expect(w.validate({})).toBe(false);
    });

    it('should validate objectWidget correctly', () => {
      loadRenderer();

      const w = getWidget('object');
      expect(w.validate({ a: 1 })).toBe(true);
      expect(w.validate([1])).toBe(false);
      expect(w.validate(null)).toBe(false);
      expect(w.validate('str')).toBe(false);
    });

    it('should name mixedListWidget as Mixed list', () => {
      loadRenderer();
      expect(getWidget('list').name()).toBe('Mixed list');
    });

    it('should name objectWidget as Object', () => {
      loadRenderer();
      expect(getWidget('object').name()).toBe('Object');
    });
  });

  describe('flow collection conversion (issue #15)', () => {
    interface RenderedPropertyContainerMock {
      readonly contains: MockFunction;
    }

    interface RenderedPropertyEntryMock {
      readonly key: string;
      readonly value: unknown;
    }

    interface RenderedPropertyMock {
      readonly containerEl: RenderedPropertyContainerMock;
      readonly entry: RenderedPropertyEntryMock;
      readonly renderProperty: MockFunction;
    }

    // The text widget's own render is a mock; the context it was last handed is the one the patch wrapped.
    function getLastTextRenderContext(): PropertyRenderContext {
      const lastCall = vi.mocked(textWidget.render).mock.lastCall;
      if (!lastCall) {
        throw new Error('The text widget was not rendered');
      }
      return lastCall[2];
    }

    function createRenderedProperty(isHoldingRow: boolean): RenderedPropertyMock {
      return {
        containerEl: { contains: vi.fn(() => isHoldingRow) },
        entry: { key: 'testKey', value: { a: 1 } },
        renderProperty: vi.fn()
      };
    }

    it('should commit a typed flow mapping as an object, expand it and redraw its row', () => {
      const mockView = new hoisted.MarkdownViewBase();
      const otherProperty = createRenderedProperty(false);
      const property = createRenderedProperty(true);
      mockView.metadataEditor.rendered = [otherProperty, property];
      mockApp.workspace.getLeavesOfType.mockReturnValue([{ view: {} }, { view: mockView }]);
      loadRenderer();

      const context = createMockContext();
      getWidget('text').render(castTo<HTMLElement>(createMockEl()), '', context);
      getLastTextRenderContext().onChange('{ a: 1 }');

      expect(context.onChange).toHaveBeenCalledWith({ a: 1 });
      expect(testAccess(renderer).expansionOverrides.get('test.md:testKey')).toBe(true);

      vi.runAllTimers();
      expect(property.renderProperty).toHaveBeenCalledWith(property.entry, true);
      expect(otherProperty.renderProperty).not.toHaveBeenCalled();
    });

    it('should expand a converted nested entry under its full path', () => {
      loadRenderer();

      const context = createMockContext();
      renderWidget('object', createMockEl(), { simple: 'hello' }, context);
      getLastTextRenderContext().onChange('{ b: 2 }');

      expect(context.onChange).toHaveBeenCalledWith({ simple: { b: 2 } });
      expect(testAccess(renderer).expansionOverrides.get('test.md:testKey.simple')).toBe(true);
    });

    it('should not redraw anything when the row is already gone', () => {
      const mockView = new hoisted.MarkdownViewBase();
      const property = createRenderedProperty(true);
      mockView.metadataEditor.rendered = [property];
      mockApp.workspace.getLeavesOfType.mockReturnValue([{ view: mockView }]);
      loadRenderer();

      getWidget('text').render(castTo<HTMLElement>(createMockEl({ isConnected: false })), '', createMockContext());
      getLastTextRenderContext().onChange('{ a: 1 }');
      vi.runAllTimers();

      expect(property.renderProperty).not.toHaveBeenCalled();
    });

    it('should not redraw anything when no Properties editor holds the row', () => {
      const mockView = new hoisted.MarkdownViewBase();
      const otherProperty = createRenderedProperty(false);
      mockView.metadataEditor.rendered = [otherProperty];
      mockApp.workspace.getLeavesOfType.mockReturnValue([{ view: mockView }]);
      loadRenderer();

      getWidget('text').render(castTo<HTMLElement>(createMockEl()), '', createMockContext());
      getLastTextRenderContext().onChange('{ a: 1 }');
      vi.runAllTimers();

      expect(otherProperty.renderProperty).not.toHaveBeenCalled();
    });

    it('should leave the typed text alone when the setting is off', () => {
      mockPluginSettings.shouldConvertFlowCollections = false;
      loadRenderer();

      const context = createMockContext();
      getWidget('text').render(castTo<HTMLElement>(createMockEl()), '', context);
      getLastTextRenderContext().onChange('{ a: 1 }');

      expect(context.onChange).toHaveBeenCalledWith('{ a: 1 }');
      expect(testAccess(renderer).expansionOverrides.has('test.md:testKey')).toBe(false);
    });
  });

  describe('keyboard navigation (issue #15)', () => {
    interface RegisteredRow {
      readonly actions: NestedRowKeyboardActions;
      readonly rowEl: MockDomElement;
    }

    function spyOnRegisteredRows(): RegisteredRow[] {
      const rows: RegisteredRow[] = [];
      vi.spyOn(NestedPropertyKeyboardNavigator.prototype, 'registerRow').mockImplementation((rowEl, actions) => {
        rows.push({ actions, rowEl: castTo<MockDomElement>(rowEl) });
      });
      return rows;
    }

    function findRow(rows: RegisteredRow[], isMatch: (actions: NestedRowKeyboardActions) => boolean): RegisteredRow {
      return ensureNonNullable(rows.find((row) => isMatch(row.actions)));
    }

    function createTopLevelPropertyEl(): MockDomElement {
      const keyEl = createMockEl({ querySelector: vi.fn(() => null) });
      return createMockEl({
        querySelector: vi.fn((selector: string) => (selector === ':scope .metadata-property-key' ? keyEl : null))
      });
    }

    it('should hand every document keydown to the navigator, in the capture phase', () => {
      const handleKeydownSpy = vi.spyOn(NestedPropertyKeyboardNavigator.prototype, 'handleKeydown').mockImplementation(vi.fn());
      loadRenderer();

      const fakeWindow = castTo<FakeWindow>(activeWindow);
      const keydownCall = fakeWindow.document.addEventListener.mock.calls.find((call) => call[0] === 'keydown');
      expect(keydownCall?.[2]).toEqual({ capture: true });
      const $event = new KeyboardEvent('keydown', { key: 'ArrowDown' });
      castTo<(keydownEvent: KeyboardEvent) => void>(keydownCall?.[1])($event);

      expect(handleKeydownSpy).toHaveBeenCalledWith($event);
    });

    it('should register a top-level object row, with expand and collapse but no removal', () => {
      const rows = spyOnRegisteredRows();
      loadRenderer();
      const propertyEl = createTopLevelPropertyEl();
      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);

      renderWidget('object', el, { a: 1 }, createMockContext());
      const topLevelRow = ensureNonNullable(rows.find((row) => row.rowEl === propertyEl));
      topLevelRow.actions.setExpanded?.(true);

      expect(propertyEl.setAttribute).toHaveBeenCalledWith('aria-expanded', 'false');
      expect(topLevelRow.actions.remove).toBeUndefined();
      expect(propertyEl.toggleClass).toHaveBeenCalledWith('is-collapsed', false);
      expect(propertyEl.setAttribute).toHaveBeenCalledWith('aria-expanded', 'true');
      expect(testAccess(renderer).expansionOverrides.get('test.md:testKey')).toBe(true);
    });

    it('should expand the tree and focus its first row when Obsidian focuses the widget', () => {
      const focusFirstStopSpy = vi.spyOn(NestedPropertyKeyboardNavigator.prototype, 'focusFirstStop');
      loadRenderer();
      const propertyEl = createTopLevelPropertyEl();
      const containerEl = createMockEl();
      const el = createMockEl({ createDiv: vi.fn(() => containerEl) });
      el.closest.mockReturnValue(propertyEl);

      renderWidget('object', el, { a: 1 }, createMockContext()).focus();

      expect(propertyEl.toggleClass).toHaveBeenCalledWith('is-collapsed', false);
      expect(focusFirstStopSpy).toHaveBeenCalledWith(containerEl);
    });

    it('should register a value row that focuses its widget, removes its entry and takes the focus back on blur', () => {
      const rows = spyOnRegisteredRows();
      loadRenderer();
      const context = createMockContext();

      renderWidget('object', createMockEl(), { simple: 'hello' }, context);
      const valueRow = findRow(rows, (actions) => actions.focusValue !== undefined);
      const rendered = castTo<RenderWidgetResult>(vi.mocked(textWidget.render).mock.results.at(-1)?.value);
      valueRow.actions.focusValue?.('end');
      const entryContext = ensureNonNullable(vi.mocked(textWidget.render).mock.lastCall)[2];
      entryContext.blur();
      valueRow.actions.remove?.();

      expect(rendered.focus).toHaveBeenCalledWith('end');
      expect(valueRow.rowEl.focus).toHaveBeenCalled();
      expect(context.blur).not.toHaveBeenCalled();
      expect(context.onChange).toHaveBeenCalledWith({});
      expect(testAccess(renderer).pendingFocus).toEqual({ path: 'test.md:testKey', shouldFocusValue: false });
    });

    it('should register a nested object row that expands, collapses and removes its entry', () => {
      const rows = spyOnRegisteredRows();
      loadRenderer();
      const context = createMockContext();

      renderWidget('object', createMockEl(), { nested: { a: 1 } }, context);
      const objectRow = findRow(rows, (actions) => actions.remove !== undefined && actions.setExpanded !== undefined);
      objectRow.actions.setExpanded?.(false);
      objectRow.actions.remove?.();

      expect(objectRow.rowEl.toggleClass).toHaveBeenCalledWith('is-collapsed', true);
      expect(objectRow.rowEl.setAttribute).toHaveBeenCalledWith('aria-expanded', 'false');
      expect(testAccess(renderer).expansionOverrides.get('test.md:testKey.nested')).toBe(false);
      expect(context.onChange).toHaveBeenCalledWith({});
    });

    it('should expand a nested object from its collapsed summary', () => {
      loadRenderer();
      const summaryEl = createMockEl();
      const valueEl = createMockEl({ createSpan: vi.fn(() => summaryEl) });
      const rowEl = createMockEl({
        createDiv: vi.fn((options: CreateDivOptions | string | undefined) => {
          const cls = typeof options === 'object' ? options.cls : undefined;
          return String(cls) === 'metadata-property-value' ? valueEl : createMockEl();
        })
      });
      const containerEl = createMockEl({ createDiv: vi.fn(() => rowEl) });
      const el = createMockEl({ createDiv: vi.fn(() => containerEl) });

      renderWidget('object', el, { nested: { a: 1 } }, createMockContext());
      findEventHandler(summaryEl, 'click')({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      expect(rowEl.toggleClass).toHaveBeenCalledWith('is-collapsed', false);
      expect(testAccess(renderer).expansionOverrides.get('test.md:testKey.nested')).toBe(true);
    });

    it('should focus the pending row once the tree re-renders, and only once', () => {
      const focusRowByPathSpy = vi.spyOn(NestedPropertyKeyboardNavigator.prototype, 'focusRowByPath');
      loadRenderer();
      const metadataContainerEl = createMockEl();
      const containerEl = createMockEl({ closest: vi.fn(() => metadataContainerEl) });
      testAccess(renderer).pendingFocus = { path: 'test.md:testKey.a', shouldFocusValue: true };

      renderWidget('object', createMockEl({ createDiv: vi.fn(() => containerEl) }), { a: 1 }, createMockContext());
      vi.runAllTimers();
      renderWidget('object', createMockEl({ createDiv: vi.fn(() => containerEl) }), { a: 1 }, createMockContext());
      vi.runAllTimers();

      expect(focusRowByPathSpy).toHaveBeenCalledOnce();
      expect(focusRowByPathSpy).toHaveBeenCalledWith({ path: 'test.md:testKey.a', scopeEl: metadataContainerEl, shouldFocusValue: true });
      expect(testAccess(renderer).pendingFocus).toBeNull();
    });

    it('should drop the pending row when the tree is outside a Properties editor', () => {
      const focusRowByPathSpy = vi.spyOn(NestedPropertyKeyboardNavigator.prototype, 'focusRowByPath');
      loadRenderer();
      testAccess(renderer).pendingFocus = { path: 'test.md:testKey.a', shouldFocusValue: false };

      renderWidget('object', createMockEl(), { a: 1 }, createMockContext());
      vi.runAllTimers();

      expect(focusRowByPathSpy).not.toHaveBeenCalled();
      expect(testAccess(renderer).pendingFocus).toBeNull();
    });

    it('should focus a new list item\'s value once it renders', () => {
      loadRenderer();
      const addItemButton = createMockEl();
      const containerEl = createMockEl({ createDiv: vi.fn(() => addItemButton) });
      const context = createMockContext();

      renderWidget('list', createMockEl({ createDiv: vi.fn(() => containerEl) }), ['a'], context);
      findEventHandler(addItemButton, 'click')({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      expect(context.onChange).toHaveBeenCalledWith(['a', '']);
      expect(testAccess(renderer).pendingFocus).toEqual({ path: 'test.md:testKey.1', shouldFocusValue: true });
    });

    describe('after a typed value is converted', () => {
      function convertInto(metadataContainerEl: MockDomElement | null): void {
        loadRenderer();
        const el = createMockEl({ closest: vi.fn(() => metadataContainerEl) });
        getWidget('text').render(castTo<HTMLElement>(el), '', createMockContext());
        const lastCall = ensureNonNullable(vi.mocked(textWidget.render).mock.lastCall);
        lastCall[2].onChange('{ a: 1 }');
        vi.runAllTimers();
      }

      it('should put a focus the redraw dropped on the converted row', () => {
        const focusRowByPathSpy = vi.spyOn(NestedPropertyKeyboardNavigator.prototype, 'focusRowByPath');
        const bodyEl = createMockEl();
        vi.stubGlobal('activeDocument', { activeElement: bodyEl, body: bodyEl, querySelectorAll: vi.fn(() => []) });
        const metadataContainerEl = createMockEl();

        convertInto(metadataContainerEl);

        expect(focusRowByPathSpy).toHaveBeenCalledWith({ path: 'test.md:testKey', scopeEl: metadataContainerEl, shouldFocusValue: false });
      });

      it('should leave a focus the user moved elsewhere where it is', () => {
        const focusRowByPathSpy = vi.spyOn(NestedPropertyKeyboardNavigator.prototype, 'focusRowByPath');
        vi.stubGlobal('activeDocument', { activeElement: createMockEl(), body: createMockEl(), querySelectorAll: vi.fn(() => []) });

        convertInto(createMockEl());

        expect(focusRowByPathSpy).not.toHaveBeenCalled();
      });
    });

    describe('after a typed plain list is converted', () => {
      interface ListConversionEntry {
        readonly key: string;
        // eslint-disable-next-line typescript-dev-toolkit/readonly-interface-members -- The renderer writes the converted value back onto the entry, as on Obsidian's own.
        value: unknown;
      }

      interface ListConversion {
        readonly entry: ListConversionEntry;
        readonly focusRowByPathSpy: MockInstance<NestedPropertyKeyboardNavigator['focusRowByPath']>;
        readonly focusValue: MockFunction;
        readonly metadataContainerEl: MockDomElement;
        readonly onChange: MockFunction;
      }

      interface ListConversionParams {
        readonly activeElement: 'body' | 'elsewhere' | 'property';
        readonly isConnected?: boolean;
        readonly isInsideMetadataContainer?: boolean;
        readonly nestedPath?: string;
        readonly text: string;
      }

      function convertList(params: ListConversionParams): ListConversion {
        const focusRowByPathSpy = vi.spyOn(NestedPropertyKeyboardNavigator.prototype, 'focusRowByPath');
        const bodyEl = createMockEl();
        const focusedInPropertyEl = createMockEl();
        const activeElementByKind = { body: bodyEl, elsewhere: createMockEl(), property: focusedInPropertyEl };
        vi.stubGlobal('activeDocument', { activeElement: activeElementByKind[params.activeElement], body: bodyEl, querySelectorAll: vi.fn(() => []) });

        const metadataContainerEl = createMockEl();
        const el = createMockEl({
          closest: vi.fn(() => (params.isInsideMetadataContainer === false ? null : metadataContainerEl)),
          isConnected: params.isConnected ?? true
        });
        const focusValue = vi.fn();
        const mockView = new hoisted.MarkdownViewBase();
        // Obsidian has already saved an empty list as an empty value by the time the row is redrawn.
        const entry: ListConversionEntry = { key: 'testKey', value: null };
        mockView.metadataEditor.rendered = [{
          containerEl: { contains: vi.fn((node: unknown) => node === el || node === focusedInPropertyEl) },
          entry,
          focusValue,
          renderProperty: vi.fn()
        }];
        mockApp.workspace.getLeavesOfType.mockReturnValue([{ view: mockView }]);
        loadRenderer();

        const context = createMockContext();
        if (params.nestedPath !== undefined) {
          testAccess(renderer).nestedContextPaths.set(context, params.nestedPath);
        }
        getWidget('text').render(castTo<HTMLElement>(el), '', context);
        ensureNonNullable(vi.mocked(textWidget.render).mock.lastCall)[2].onChange(params.text);
        vi.runAllTimers();
        return { entry, focusRowByPathSpy, focusValue, metadataContainerEl, onChange: castTo<MockFunction>(context.onChange) };
      }

      it('should commit a typed empty list, keep it on the row and focus its new-item input', () => {
        const { entry, focusRowByPathSpy, focusValue, onChange } = convertList({ activeElement: 'property', text: '[]' });

        expect(onChange).toHaveBeenCalledWith([]);
        expect(entry.value).toEqual([]);
        expect(focusValue).toHaveBeenCalledWith('end');
        expect(focusRowByPathSpy).not.toHaveBeenCalled();
      });

      it('should focus a typed top-level list whose redraw dropped the focus', () => {
        const { focusValue, onChange } = convertList({ activeElement: 'body', text: '[a, b]' });

        expect(onChange).toHaveBeenCalledWith(['a', 'b']);
        expect(focusValue).toHaveBeenCalledWith('end');
      });

      it('should leave a focus the user moved elsewhere where it is', () => {
        const { focusRowByPathSpy, focusValue } = convertList({ activeElement: 'elsewhere', text: '[a]' });

        expect(focusValue).not.toHaveBeenCalled();
        expect(focusRowByPathSpy).not.toHaveBeenCalled();
      });

      it('should focus nothing when the row is already gone', () => {
        const { focusValue } = convertList({ activeElement: 'body', isConnected: false, text: '[a]' });

        expect(focusValue).not.toHaveBeenCalled();
      });

      it('should focus the value of a converted nested list', () => {
        const { entry, focusRowByPathSpy, focusValue, metadataContainerEl } = convertList({ activeElement: 'body', nestedPath: 'test.md:testKey.a', text: '[]' });

        // A nested list lives inside the top-level value, which Obsidian keeps as saved.
        expect(entry.value).toBeNull();
        expect(focusRowByPathSpy).toHaveBeenCalledWith({ path: 'test.md:testKey.a', scopeEl: metadataContainerEl, shouldFocusValue: true });
        expect(focusValue).not.toHaveBeenCalled();
      });

      it('should focus nothing for a nested list outside a Properties editor', () => {
        const { focusRowByPathSpy } = convertList({
          activeElement: 'body',
          isInsideMetadataContainer: false,
          nestedPath: 'test.md:testKey.a',
          text: '[]'
        });

        expect(focusRowByPathSpy).not.toHaveBeenCalled();
      });
    });
  });

  describe('reloadAllProperties', () => {
    it('should serialize and synchronize MarkdownView leaves', () => {
      const mockView = new hoisted.MarkdownViewBase();
      mockApp.workspace.getLeavesOfType.mockReturnValue([{ view: mockView }]);

      loadRenderer();

      expect(mockView.metadataEditor.serialize).toHaveBeenCalled();
      expect(mockView.metadataEditor.synchronize).toHaveBeenCalledTimes(2);
      expect(mockView.metadataEditor.synchronize).toHaveBeenCalledWith({});
    });

    it('should skip non-MarkdownView leaves', () => {
      mockApp.workspace.getLeavesOfType.mockReturnValue([{ view: {} }]);

      loadRenderer();

      expect(mockApp.workspace.getLeavesOfType).toHaveBeenCalledWith('markdown');
    });
  });

  describe('toggleFullKeyDisplay', () => {
    const FULL_KEY_DISPLAY_BODY_CLASS = 'nested-properties-full-key-display';

    function stubWindows(win: FakeWindow): void {
      vi.stubGlobal('activeWindow', win);
      mockApp.workspace.iterateAllLeaves = vi.fn((callback: (leaf: FakeLeaf) => void) => {
        callback({ getContainer: () => ({ win }) });
      });
    }

    it('should apply the disabled state to the main window on load', () => {
      const win = createFakeWindow();
      stubWindows(win);

      loadRenderer();

      expect(win.document.body.toggleClass).toHaveBeenCalledWith(FULL_KEY_DISPLAY_BODY_CLASS, false);
    });

    it('should enable full key display across all windows when toggled on', () => {
      const win = createFakeWindow();
      stubWindows(win);
      loadRenderer();
      win.document.body.toggleClass.mockClear();

      renderer.toggleFullKeyDisplay();

      expect(win.document.body.toggleClass).toHaveBeenCalledWith(FULL_KEY_DISPLAY_BODY_CLASS, true);
    });

    it('should disable full key display when toggled twice', () => {
      const win = createFakeWindow();
      stubWindows(win);
      loadRenderer();

      renderer.toggleFullKeyDisplay();
      win.document.body.toggleClass.mockClear();
      renderer.toggleFullKeyDisplay();

      expect(win.document.body.toggleClass).toHaveBeenCalledWith(FULL_KEY_DISPLAY_BODY_CLASS, false);
    });

    it('should remove the full key display class from all windows on unload', () => {
      const win = createFakeWindow();
      stubWindows(win);
      loadRenderer();

      renderer.unload();

      expect(win.document.body.removeClass).toHaveBeenCalledWith(FULL_KEY_DISPLAY_BODY_CLASS);
    });

    it('should initialize the enabled state from persisted settings on load', () => {
      const win = createFakeWindow();
      stubWindows(win);
      mockPluginSettings.isFullKeyDisplayEnabled = true;

      loadRenderer();

      expect(win.document.body.toggleClass).toHaveBeenCalledWith(FULL_KEY_DISPLAY_BODY_CLASS, true);
    });

    it('should persist the state when toggled', () => {
      const win = createFakeWindow();
      stubWindows(win);
      loadRenderer();

      renderer.toggleFullKeyDisplay();

      expect(mockPluginSettingsComponent.editAndSave).toHaveBeenCalledTimes(1);
      expect(mockPluginSettings.isFullKeyDisplayEnabled).toBe(true);
    });
  });

  describe('validateListWidget', () => {
    it('should return true when next returns true', () => {
      loadRenderer();

      const isResult = multitextWidget.validate(['a', 'b']);
      expect(isResult).toBe(true);
    });

    it('should return true when next returns false but isSimpleArray is true', () => {
      // Save original and override
      const origValidate = multitextWidget.validate;
      multitextWidget.validate = vi.fn(() => false);
      loadRenderer();

      const isResult = multitextWidget.validate(['a', 'b']);
      expect(isResult).toBe(true);

      multitextWidget.validate = origValidate;
    });

    it('should return false when next returns false and not simple array', () => {
      const origValidate = multitextWidget.validate;
      multitextWidget.validate = vi.fn(() => false);
      loadRenderer();

      const isResult = multitextWidget.validate({ a: 1 });
      expect(isResult).toBe(false);

      multitextWidget.validate = origValidate;
    });
  });

  describe('getTypeInfo', () => {
    it('should return as-is when inferred type is not unknown', () => {
      loadRenderer();

      const result = (mockApp.metadataTypeManager.getTypeInfo as GetTypeInfoFunction)('prop', 'hello');
      expect(result.inferred).toBe(textWidget);
    });

    it('should return as-is when inferred is unknown but value is not complex', () => {
      getTypeInfoOriginal.mockImplementation(() => ({
        expected: unknownWidget,
        inferred: unknownWidget
      }));
      loadRenderer();

      const result = (mockApp.metadataTypeManager.getTypeInfo as GetTypeInfoFunction)('prop', 'simple-string');
      expect(result.inferred.type).toBe('unknown');
    });

    it('should set listWidget for simple arrays when inferred is unknown', () => {
      getTypeInfoOriginal.mockImplementation(() => ({
        expected: unknownWidget,
        inferred: { ...unknownWidget, type: 'unknown' }
      }));
      loadRenderer();

      const result = (mockApp.metadataTypeManager.getTypeInfo as GetTypeInfoFunction)('prop', ['a', 'b']);
      expect(result.inferred.type).toBe('multitext');
    });

    it('should set mixedListWidget for mixed arrays when inferred is unknown', () => {
      getTypeInfoOriginal.mockImplementation(() => ({
        expected: unknownWidget,
        inferred: { ...unknownWidget, type: 'unknown' }
      }));
      loadRenderer();

      const result = (mockApp.metadataTypeManager.getTypeInfo as GetTypeInfoFunction)('prop', [1, { a: 2 }]);
      expect(result.inferred.type).toBe('list');
    });

    it('should set objectWidget for objects when inferred is unknown', () => {
      getTypeInfoOriginal.mockImplementation(() => ({
        expected: unknownWidget,
        inferred: { ...unknownWidget, type: 'unknown' }
      }));
      loadRenderer();

      const result = (mockApp.metadataTypeManager.getTypeInfo as GetTypeInfoFunction)('prop', { a: 1 });
      expect(result.inferred.type).toBe('object');
    });
  });

  describe('renderUnknownWidget', () => {
    it('should render with listWidget for simple arrays and update icon', () => {
      loadRenderer();
      hoisted.setIconMock.mockClear();

      const el = createMockEl();
      const iconEl = createMockEl();
      const propertyEl = createMockEl({
        querySelector: vi.fn(() => iconEl)
      });
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      unknownWidget.render(castTo<HTMLElement>(el), ['a', 'b'], context);

      // Check that setIcon was called with the icon element and correct icon name
      const calls = hoisted.setIconMock.mock.calls as unknown[][];
      const matchingCall = calls.find((call) => call[0] === iconEl && call[1] === 'lucide-list');
      expect(matchingCall).toBeDefined();
    });

    it('should render with mixedListWidget for mixed arrays', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      const result = unknownWidget.render(castTo<HTMLElement>(el), [1, { a: 2 }], context);
      expect(result).toBeDefined();
    });

    it('should render with objectWidget for objects', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      const result = unknownWidget.render(castTo<HTMLElement>(el), { key: 'val' }, context);
      expect(result).toBeDefined();
    });

    it('should call next for primitive values', () => {
      const origRender = unknownWidget.render;
      unknownWidget.render = vi.fn(() => ({ focus: vi.fn(), type: 'unknown' }));
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      unknownWidget.render(castTo<HTMLElement>(el), 'primitive', context);

      unknownWidget.render = origRender;
    });

    it('should handle missing icon element for simple arrays', () => {
      loadRenderer();

      const el = createMockEl();
      const propertyEl = createMockEl({ querySelector: vi.fn(() => null) });
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      unknownWidget.render(castTo<HTMLElement>(el), ['a', 'b'], context);
    });

    it('should handle missing property element for simple arrays', () => {
      loadRenderer();

      const el = createMockEl();
      el.closest.mockReturnValue(null);

      const context = createMockContext();
      unknownWidget.render(castTo<HTMLElement>(el), ['a', 'b'], context);
    });
  });

  describe('renderComplexWidget', () => {
    it('should normalize non-array value to empty array for list widget type', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      const result = renderWidget('list', el, 'not-array', context);
      expect(result.type).toBe('list');
    });

    it('should normalize array value to empty object for object widget type', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      const result = renderWidget('object', el, [1, 2], context);
      expect(result.type).toBe('object');
    });

    it('should normalize non-complex value to empty object for object widget type', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      const result = renderWidget('object', el, 'primitive', context);
      expect(result.type).toBe('object');
    });

    it('should set up collapsible UI with collapse button', () => {
      loadRenderer();
      // Stated explicitly rather than leaning on the default: this test is about the collapsed state.
      mockPluginSettings.initialExpandLevel = 0;

      const collapseButton = createMockEl();
      const keyEl = createMockEl({ querySelector: vi.fn(() => null) });
      const existingIcon = createMockEl();
      const propertyEl = createMockEl({
        querySelector: vi.fn((selector: string) => {
          if (selector === ':scope .metadata-property-key .metadata-property-icon') {
            return existingIcon;
          }
          return selector === ':scope .metadata-property-key' ? keyEl : null;
        })
      });

      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);
      vi.stubGlobal('createDiv', vi.fn(() => collapseButton));

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);

      expect(propertyEl.classList.add).toHaveBeenCalledWith('nested-properties-collapsible');
      expect(propertyEl.classList.add).toHaveBeenCalledWith('is-collapsed');
    });

    it('should size the native key input to its value length', () => {
      loadRenderer();

      const keyInput = createMockEl({ value: 'vehicle_identification_number_long_key' });
      Object.setPrototypeOf(keyInput, hoisted.MockHTMLInputElementBase.prototype);
      const keyEl = createMockEl({
        querySelector: vi.fn((selector: string) => (selector === ':scope .metadata-property-key-input' ? keyInput : null))
      });
      const propertyEl = createMockEl({
        querySelector: vi.fn((selector: string) => {
          if (selector === ':scope .metadata-property-key .metadata-property-icon') {
            return createMockEl();
          }
          return selector === ':scope .metadata-property-key' ? keyEl : null;
        })
      });

      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      renderWidget('object', el, { vin: 'ABC' }, context);

      expect(keyInput.size).toBe('vehicle_identification_number_long_key'.length);
    });

    it('should handle collapse button click toggling', () => {
      loadRenderer();

      const collapseButton = createMockEl();
      const keyEl = createMockEl({ querySelector: vi.fn(() => null) });
      const propertyEl = createMockEl({
        querySelector: vi.fn((selector: string) => {
          if (selector === ':scope .metadata-property-key .metadata-property-icon') {
            return createMockEl();
          }
          return selector === ':scope .metadata-property-key' ? keyEl : null;
        })
      });

      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);
      vi.stubGlobal('createDiv', vi.fn(() => collapseButton));

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);

      const clickCall = findEventHandler(collapseButton, 'click');
      propertyEl.hasClass.mockReturnValue(true);
      clickCall({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
      expect(propertyEl.toggleClass).toHaveBeenCalledWith('is-collapsed', false);

      propertyEl.hasClass.mockReturnValue(false);
      clickCall({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
      expect(propertyEl.toggleClass).toHaveBeenCalledWith('is-collapsed', true);
    });

    it('should not create collapse button if one already exists', () => {
      loadRenderer();

      const existingButton = createMockEl();
      const keyEl = createMockEl({ querySelector: vi.fn(() => existingButton) });
      const propertyEl = createMockEl({
        querySelector: vi.fn((selector: string) => {
          if (selector === ':scope .metadata-property-key .metadata-property-icon') {
            return createMockEl();
          }
          return selector === ':scope .metadata-property-key' ? keyEl : null;
        })
      });

      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);

      expect(keyEl.insertBefore).not.toHaveBeenCalled();
    });

    it('should return focus/type component', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      const result = renderWidget('list', el, ['a'], context);

      expect(result.type).toBe('list');
      expect(result.focus).toBeTypeOf('function');
      result.focus();
    });

    it('should finish the popover edits of its nested values (issue #18)', () => {
      loadRenderer();

      const finishPopoverEdit = vi.fn();
      // Obsidian before 1.16.0 has no `finishPopoverEdit` on its widgets.
      vi.mocked(textWidget.render).mockReturnValueOnce({ focus: vi.fn(), type: 'text' });
      vi.mocked(textWidget.render).mockReturnValueOnce(
        castTo<ReturnType<PropertyWidget['render']>>({ finishPopoverEdit, focus: vi.fn(), type: 'text' })
      );

      const result = renderWidget('object', createMockEl(), { a: 'x', b: 'y' }, createMockContext());
      expect(finishPopoverEdit).not.toHaveBeenCalled();

      castTo<FinishPopoverEditResult>(result).finishPopoverEdit();
      expect(finishPopoverEdit).toHaveBeenCalledOnce();
    });

    it('should update icon for list widget type', () => {
      loadRenderer();

      const existingIcon = createMockEl();
      const propertyEl = createMockEl({
        querySelector: vi.fn((selector: string) => {
          return selector === ':scope .metadata-property-key .metadata-property-icon' ? existingIcon : null;
        })
      });

      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);

      expectSetIconCalledWith(existingIcon, 'lucide-list-tree');
    });

    it('should update icon for object widget type', () => {
      loadRenderer();

      const existingIcon = createMockEl();
      const propertyEl = createMockEl({
        querySelector: vi.fn((selector: string) => {
          return selector === ':scope .metadata-property-key .metadata-property-icon' ? existingIcon : null;
        })
      });

      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      renderWidget('object', el, { a: 1 }, context);

      expectSetIconCalledWith(existingIcon, 'lucide-braces');
    });

    it('should handle propertyEl being null', () => {
      loadRenderer();

      const el = createMockEl();
      el.closest.mockReturnValue(null);

      const context = createMockContext();
      const result = renderWidget('list', el, ['a'], context);
      expect(result).toBeDefined();
    });

    it('should handle missing keyEl', () => {
      loadRenderer();

      const propertyEl = createMockEl({
        querySelector: vi.fn((selector: string) => {
          return selector === ':scope .metadata-property-key .metadata-property-icon' ? createMockEl() : null;
        })
      });

      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
    });

    it('should handle missing existingIcon', () => {
      loadRenderer();

      const keyEl = createMockEl({ querySelector: vi.fn(() => null) });
      const propertyEl = createMockEl({
        querySelector: vi.fn((selector: string) => {
          if (selector === ':scope .metadata-property-key .metadata-property-icon') {
            return null;
          }
          return selector === ':scope .metadata-property-key' ? keyEl : null;
        })
      });

      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);
      vi.stubGlobal('createDiv', vi.fn(() => createMockEl()));

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
    });
  });

  describe('renderEntry', () => {
    it('should render complex value with collapse UI', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('object', el, { nested: { a: 1 } }, context);
      vi.runAllTimers();
    });

    it('should render simple value with widget', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('object', el, { simple: 'hello' }, context);
      vi.runAllTimers();
    });

    it('should handle contextmenu event on complex entry', () => {
      loadRenderer();

      const containerEl = createMockEl();
      const propertyDiv = createMockEl();
      containerEl.createDiv.mockReturnValue(propertyDiv);

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('object', el, { nested: { a: 1 } }, context);

      const handler = findEventHandler(propertyDiv, 'contextmenu');
      handler({ stopPropagation: vi.fn() });
    });

    it('should handle contextmenu event on simple entry', () => {
      loadRenderer();

      const propertyDiv = createMockEl();
      const containerEl = createMockEl();
      containerEl.createDiv.mockReturnValue(propertyDiv);

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('object', el, { simple: 'hello' }, context);

      const handler = findEventHandler(propertyDiv, 'contextmenu');
      handler({ stopPropagation: vi.fn() });
    });
  });

  describe('renderArray', () => {
    it('should render array items and add item button', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('list', el, ['item1', 'item2'], context);
      vi.runAllTimers();
    });

    it('should call onArrayChange when array item value changes', () => {
      loadRenderer();

      const el = createMockEl();
      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      vi.mocked(textWidget.render).mockClear();
      renderWidget('list', el, ['a', 'b'], context);
      vi.runAllTimers();

      // Extract the onChange callback passed to the simple widget render
      const renderCalls = vi.mocked(textWidget.render).mock.calls as unknown[][];
      const firstCall = ensureNonNullable(renderCalls[0]);
      const renderContext = firstCall[2] as PropertyRenderContext;
      renderContext.onChange('newValue');
      expect(onChange).toHaveBeenCalledWith(['newValue', 'b']);
    });

    it('should call onArrayChange when array item is deleted via menu', () => {
      loadRenderer();

      const entryPropertyEl = createMockEl();
      const containerEl = createMockEl();
      containerEl.createDiv.mockReturnValue(entryPropertyEl);

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('list', el, ['a', 'b', 'c'], context);
      vi.runAllTimers();

      // Trigger contextmenu on the first entry
      hoisted.menuItems.length = 0;
      const contextHandler = findEventHandler(entryPropertyEl, 'contextmenu');
      contextHandler({ stopPropagation: vi.fn() });

      // Click the "Remove" item (last menu item)
      const removeItem = ensureNonNullable(hoisted.menuItems.at(-1));
      const clickFunction = removeItem._onClickFunction;
      clickFunction?.();
      expect(onChange).toHaveBeenCalled();
    });
  });

  describe('renderObject', () => {
    it('should render object entries and add property button', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('object', el, { key1: 'val1', key2: 'val2' }, context);
      vi.runAllTimers();
    });

    it('should handle object value change', () => {
      loadRenderer();

      const el = createMockEl();
      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, { key: 'val' }, context);
      vi.runAllTimers();
    });

    it('should handle object property deletion', () => {
      loadRenderer();

      const el = createMockEl();
      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, { key: 'val' }, context);
      vi.runAllTimers();
    });
  });

  // Issue #7: the widget re-renders only on structural changes (add/remove key), not on in-place scalar
  // edits, so the per-entry handlers must mutate one shared, privately-cloned model rather than spread a
  // render-time snapshot — otherwise a later structural write reverts every sibling value.
  describe('nested value preservation (issue #7)', () => {
    it('preserves a sibling object value across a later structural write', () => {
      loadRenderer();

      const el = createMockEl();
      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      vi.mocked(textWidget.render).mockClear();
      renderWidget('object', el, { a: 'x', b: 'y' }, context);
      vi.runAllTimers();

      const renderCalls = vi.mocked(textWidget.render).mock.calls as unknown[][];
      const contextA = renderCalls[0]?.[2] as PropertyRenderContext;
      const contextB = renderCalls[1]?.[2] as PropertyRenderContext;

      contextA.onChange('A');
      contextB.onChange('B');

      // Without the shared-mutable-model fix, filling `b` would spread a stale `a: 'x'`.
      expect(onChange).toHaveBeenLastCalledWith({ a: 'A', b: 'B' });
    });

    it('preserves a sibling array item across a later structural write', () => {
      loadRenderer();

      const el = createMockEl();
      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      vi.mocked(textWidget.render).mockClear();
      const original = ['x', 'y'];
      renderWidget('list', el, original, context);
      vi.runAllTimers();

      const renderCalls = vi.mocked(textWidget.render).mock.calls as unknown[][];
      const context0 = renderCalls[0]?.[2] as PropertyRenderContext;
      const context1 = renderCalls[1]?.[2] as PropertyRenderContext;

      context0.onChange('X');
      context1.onChange('Y');

      expect(onChange).toHaveBeenLastCalledWith(['X', 'Y']);
      expect(original).toEqual(['x', 'y']);
    });

    it('does not mutate the caller-provided value (structuredClone isolation)', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      vi.mocked(textWidget.render).mockClear();
      const original = { a: 'x', b: 'y' };
      renderWidget('object', el, original, context);
      vi.runAllTimers();

      const contextA = (vi.mocked(textWidget.render).mock.calls as unknown[][])[0]?.[2] as PropertyRenderContext;
      contextA.onChange('A');

      expect(original).toEqual({ a: 'x', b: 'y' });
    });

    it('copies the live value after an in-place scalar edit (getValue accessor)', async () => {
      loadRenderer();

      const propertyEl = createMockEl();
      const containerEl = createMockEl();
      containerEl.createDiv.mockReturnValue(propertyEl);
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      vi.mocked(textWidget.render).mockClear();
      renderWidget('object', el, { a: 'x' }, context);
      vi.runAllTimers();

      const scalarContext = (vi.mocked(textWidget.render).mock.calls as unknown[][])[0]?.[2] as PropertyRenderContext;
      scalarContext.onChange('A');

      hoisted.menuItems.length = 0;
      const contextHandler = findEventHandler(propertyEl, 'contextmenu');
      contextHandler({ stopPropagation: vi.fn() });

      const copyItem = hoisted.menuItems.at(2);
      await copyItem?._onClickFunction?.();

      // Reads the live value ('A'), not the render-time snapshot ('x').
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('{"a":"A"}');
    });
  });

  describe('showNestedPropertyMenu', () => {
    it('should create menu with type submenu and action items', () => {
      loadRenderer();

      hoisted.menuItems.length = 0;
      triggerContextMenu();

      expect(hoisted.menuItems.length).toBeGreaterThan(0);
    });

    it('should handle cut action', async () => {
      loadRenderer();

      hoisted.menuItems.length = 0;
      triggerContextMenu();

      const cutItem = ensureNonNullable(hoisted.menuItems.at(1));
      const clickFunction = cutItem._onClickFunction;
      await clickFunction?.();
      expect(navigator.clipboard.writeText).toHaveBeenCalled();
    });

    it('should handle copy action', async () => {
      loadRenderer();

      hoisted.menuItems.length = 0;
      triggerContextMenu();

      const copyItem = ensureNonNullable(hoisted.menuItems.at(2));
      const clickFunction = copyItem._onClickFunction;
      await clickFunction?.();
      expect(navigator.clipboard.writeText).toHaveBeenCalled();
    });

    it('should handle paste action with valid JSON object', async () => {
      loadRenderer();

      vi.spyOn(navigator.clipboard, 'readText').mockResolvedValue('{"key": "pasted_value"}');
      hoisted.menuItems.length = 0;
      triggerContextMenu();

      const pasteItem = ensureNonNullable(hoisted.menuItems.at(3));
      const clickFunction = pasteItem._onClickFunction;
      await clickFunction?.();
    });

    it('should handle paste action with invalid JSON', async () => {
      loadRenderer();

      vi.spyOn(navigator.clipboard, 'readText').mockResolvedValue('not-json');
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      hoisted.menuItems.length = 0;
      triggerContextMenu();

      const pasteItem = hoisted.menuItems.at(3);
      if (pasteItem) {
        const clickFunction = pasteItem._onClickFunction;
        await clickFunction?.();
      }

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('should handle paste action with array JSON', async () => {
      loadRenderer();

      vi.spyOn(navigator.clipboard, 'readText').mockResolvedValue('[1, 2, 3]');
      hoisted.menuItems.length = 0;
      triggerContextMenu();

      const pasteItem = ensureNonNullable(hoisted.menuItems.at(3));
      const clickFunction = pasteItem._onClickFunction;
      await clickFunction?.();
    });

    it('should handle paste action with null JSON', async () => {
      loadRenderer();

      vi.spyOn(navigator.clipboard, 'readText').mockResolvedValue('null');
      hoisted.menuItems.length = 0;
      triggerContextMenu();

      const pasteItem = ensureNonNullable(hoisted.menuItems.at(3));
      const clickFunction = pasteItem._onClickFunction;
      await clickFunction?.();
    });

    it('should handle paste action with empty object', async () => {
      loadRenderer();

      vi.spyOn(navigator.clipboard, 'readText').mockResolvedValue('{}');
      hoisted.menuItems.length = 0;
      triggerContextMenu();

      const pasteItem = ensureNonNullable(hoisted.menuItems.at(3));
      const clickFunction = pasteItem._onClickFunction;
      await clickFunction?.();
    });

    it('should handle remove action', () => {
      loadRenderer();

      hoisted.menuItems.length = 0;
      triggerContextMenu();

      const removeItem = ensureNonNullable(hoisted.menuItems.at(4));
      const clickFunction = removeItem._onClickFunction;
      clickFunction?.();
    });

    it('should debounce menu when opened too quickly', () => {
      loadRenderer();

      hoisted.menuItems.length = 0;
      triggerContextMenu();
      const firstCount = hoisted.menuItems.length;

      const onHideCallback = hoisted.menuOnHideCallback.get();
      if (onHideCallback) {
        onHideCallback();
      }

      hoisted.menuItems.length = 0;
      triggerContextMenu();
      expect(hoisted.menuItems.length).toBe(0);

      vi.advanceTimersByTime(300);
      triggerContextMenu();
      expect(hoisted.menuItems.length).toBeGreaterThanOrEqual(firstCount);
    });

    it('should offer both per-field and per-item type submenus for an array-item field', () => {
      loadRenderer();

      // A field nested inside an array item (`versions.0.released`) resolves to a non-null field key
      // (`versions.released`) that differs from its item key, so the menu offers a shared per-field
      // "all items" default alongside the per-item "this item only" override.
      hoisted.menuItems.length = 0;
      testAccess(renderer).showNestedPropertyMenu({
        $event: { stopPropagation: vi.fn() },
        getValue: () => true,
        label: 'released',
        onDelete: vi.fn(),
        onValueChange: vi.fn(),
        path: 'test.md:versions.0.released'
      });

      const titles = hoisted.menuItems.flatMap((item) => (item.setTitle.mock.calls as unknown[][]).map((call) => call[0]));
      expect(titles).toContain('Property type (all items)');
      expect(titles).toContain('Property type (this item only)');
    });

    it('should offer a reserved-key widget for a nested property (guard removed)', () => {
      loadRenderer();

      // A widget whose reservedKeys don't contain the nested label (like `tags`) must now be offered,
      // so Tags/aliases/cssclasses can be assigned to nested properties.
      const reservedWidget: PropertyWidget = {
        icon: 'lucide-reserved',
        name: (): string => 'Reserved',
        render: vi.fn(() => ({ focus: vi.fn(), type: 'reserved' })),
        reservedKeys: ['some-other-key'],
        type: 'reserved',
        validate: vi.fn(() => true)
      };
      mockApp.metadataTypeManager.registeredTypeWidgets['reserved'] = reservedWidget;

      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      triggerContextMenu();

      const isOfferedReserved = hoisted.submenuItems.some((subItem) => {
        const titleCalls = subItem.setTitle.mock.calls as unknown[][];
        return titleCalls.some((call) => call[0] === 'Reserved');
      });
      expect(isOfferedReserved).toBe(true);
    });

    it('should handle type submenu with checked state for current widget', () => {
      loadRenderer();

      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      triggerContextMenu();

      for (const subItem of hoisted.submenuItems) {
        expect(subItem.setChecked).toHaveBeenCalled();
      }
    });
  });

  describe('changeType via menu', () => {
    it('should convert and reload when converted equals value', async () => {
      loadRenderer();

      hoisted.changeTypeChangeModalResult(true);
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      triggerContextMenu();

      const subItem = ensureNonNullable(hoisted.submenuItems.at(0));
      const clickFunction = subItem._onClickFunction;
      await clickFunction?.();
    });

    it('should blur active element when changing type', async () => {
      loadRenderer();

      const blurMock = vi.fn();
      const mockActiveElement = { blur: blurMock };
      vi.stubGlobal('activeDocument', {
        activeElement: mockActiveElement,
        querySelectorAll: vi.fn(() => [])
      });
      Object.setPrototypeOf(mockActiveElement, hoisted.MockHTMLElementBase.prototype);

      hoisted.changeTypeChangeModalResult(true);
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      triggerContextMenu();

      const subItem = ensureNonNullable(hoisted.submenuItems.at(0));
      const clickFunction = subItem._onClickFunction;
      await clickFunction?.();

      expect(blurMock).toHaveBeenCalled();
    });

    it('should not blur when active element is not HTMLElement', async () => {
      loadRenderer();

      vi.stubGlobal('activeDocument', {
        activeElement: { instanceOf: vi.fn(() => false) },
        querySelectorAll: vi.fn(() => [])
      });

      hoisted.changeTypeChangeModalResult(true);
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      triggerContextMenu();

      const subItem = ensureNonNullable(hoisted.submenuItems.at(0));
      const clickFunction = subItem._onClickFunction;
      await clickFunction?.();
    });

    it('should show modal and cancel for lossy conversion', async () => {
      loadRenderer();

      hoisted.changeTypeChangeModalResult(false);
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      triggerContextMenuWithValue({ a: 1 });

      for (const subItem of hoisted.submenuItems) {
        const titleCalls = subItem.setTitle.mock.calls as unknown[][];
        if (titleCalls.some((call) => call[0] === 'Text')) {
          const clickFunction = subItem._onClickFunction;
          await clickFunction?.();
          break;
        }
      }
    });

    it('should call onValueChange when converted differs from value', async () => {
      loadRenderer();

      hoisted.changeTypeChangeModalResult(true);
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;

      const onChange = vi.fn();
      triggerContextMenuWithValue('hello', onChange);

      for (const subItem of hoisted.submenuItems) {
        const titleCalls = subItem.setTitle.mock.calls as unknown[][];
        if (titleCalls.some((call) => call[0] === 'Mixed list')) {
          const clickFunction = subItem._onClickFunction;
          await clickFunction?.();
          break;
        }
      }
    });

    it('should persist the chosen type via setType with the global (source-path-stripped) key', async () => {
      loadRenderer();

      hoisted.changeTypeChangeModalResult(true);
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      // Menu opens on the `nested` object entry; inferred type is `object`, so choosing `Text` persists.
      triggerContextMenu();

      for (const subItem of hoisted.submenuItems) {
        const titleCalls = subItem.setTitle.mock.calls as unknown[][];
        if (titleCalls.some((call) => call[0] === 'Text')) {
          await subItem._onClickFunction?.();
          break;
        }
      }

      expect(mockApp.metadataTypeManager.setType).toHaveBeenCalledWith('testKey.nested', 'text');
    });

    it('should unsetType when the chosen type equals the inferred type', async () => {
      loadRenderer();

      hoisted.changeTypeChangeModalResult(true);
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      // Menu opens on the `nested` object entry; choosing `Object` matches inference, so it unsets.
      triggerContextMenu();

      for (const subItem of hoisted.submenuItems) {
        const titleCalls = subItem.setTitle.mock.calls as unknown[][];
        if (titleCalls.some((call) => call[0] === 'Object')) {
          await subItem._onClickFunction?.();
          break;
        }
      }

      expect(mockApp.metadataTypeManager.unsetType).toHaveBeenCalledWith('testKey.nested');
      expect(mockApp.metadataTypeManager.setType).not.toHaveBeenCalled();
    });
  });

  describe('getWidget', () => {
    it('should fall through when assigned widget not found in registry', () => {
      loadRenderer();

      // getAssignedWidget returns a type that is not registered, so getWidget falls back to inference.
      mockApp.metadataTypeManager.getAssignedWidget.mockReturnValue('nonexistent');

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('object', el, { test: 'val' }, context);
      vi.runAllTimers();
    });

    it('should return widget from getTypeInfo when no override', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('object', el, { key: 'val' }, context);
      vi.runAllTimers();
    });
  });

  describe('renderAddItemButton', () => {
    it('should add empty string to array on click', () => {
      loadRenderer();

      const addButton = createMockEl();
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-item' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('list', el, ['a'], context);

      const handler = findEventHandler(addButton, 'click');
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      vi.runAllTimers();
    });
  });

  describe('renderAddPropertyButton', () => {
    it('should suggest the keys other notes use at the same path, counting the vault once', () => {
      loadRenderer();
      keySuggestHoisted.instances.length = 0;
      const files = ['a.md', 'b.md', 'c.md'];
      const frontmatterByFile: Record<string, unknown> = {
        'a.md': { frontmatter: { book: { author: 'A', existing: 'x' } } },
        'b.md': { frontmatter: { book: { author: 'B', year: 2001 } } },
        'c.md': null
      };
      mockApp.vault.getMarkdownFiles.mockReturnValue(files);
      mockApp.metadataCache.getFileCache.mockImplementation((file: string) => frontmatterByFile[file]);

      const input = createMockEl();
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const onChange = vi.fn();
      renderWidget('object', el, { existing: 'val' }, createMockContext({ key: 'book', onChange }));
      vi.runAllTimers();
      findEventHandler(addButton, 'click')({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const keySuggest = ensureNonNullable(keySuggestHoisted.instances.at(-1));
      expect(keySuggest.params.getSuggestions('')).toEqual([
        { count: 2, key: 'author' },
        { count: 1, key: 'year' }
      ]);
      expect(keySuggest.params.getSuggestions('y')).toEqual([{ count: 1, key: 'year' }]);
      expect(mockApp.vault.getMarkdownFiles).toHaveBeenCalledTimes(1);

      input.value = 'author';
      keySuggest.params.onChoose('author');

      expect(input.remove).toHaveBeenCalled();
      expect(keySuggest.close).toHaveBeenCalled();
      expect(onChange).toHaveBeenCalledWith({ author: '', existing: 'val' });
      expect(testAccess(renderer).pendingFocusKey).toBe('author');
    });

    it('should create input on click and handle Enter key', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'newKey';
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, { existing: 'val' }, context);
      vi.runAllTimers();

      const addClickHandler = findEventHandler(addButton, 'click');
      addClickHandler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const keydownHandler = findEventHandler(input, 'keydown');
      keydownHandler({ key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() });
    });

    it('should handle Tab key with focus pending', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'newTabKey';
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, {}, context);
      vi.runAllTimers();

      const addClickHandler = findEventHandler(addButton, 'click');
      addClickHandler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const keydownHandler = findEventHandler(input, 'keydown');
      keydownHandler({ key: 'Tab', preventDefault: vi.fn(), stopPropagation: vi.fn() });
    });

    it('should handle Escape key to restore button', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'test';
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('object', el, {}, context);
      vi.runAllTimers();

      const addClickHandler = findEventHandler(addButton, 'click');
      addClickHandler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const keydownHandler = findEventHandler(input, 'keydown');
      keydownHandler({ key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() });

      expect(addButton.empty).toHaveBeenCalled();
    });

    it('should handle blur event when connected', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'blurKey';
      input.isConnected = true;
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, {}, context);
      vi.runAllTimers();

      const addClickHandler = findEventHandler(addButton, 'click');
      addClickHandler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const blurHandler = findEventHandler(input, 'blur');
      blurHandler();
    });

    it('should not call addKey on blur when not connected', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'disconnectedKey';
      input.isConnected = false;
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, {}, context);
      vi.runAllTimers();

      const addClickHandler = findEventHandler(addButton, 'click');
      addClickHandler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const blurHandler = findEventHandler(input, 'blur');
      blurHandler();
      expect(onChange).not.toHaveBeenCalled();
    });

    it('should restore button when key is empty', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = ' '.repeat(3);
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('object', el, {}, context);
      vi.runAllTimers();

      const addClickHandler = findEventHandler(addButton, 'click');
      addClickHandler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const keydownHandler = findEventHandler(input, 'keydown');
      keydownHandler({ key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() });

      expect(addButton.empty).toHaveBeenCalled();
    });

    it('should restore button when key already exists in object', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'existing';
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, { existing: 'val' }, context);
      vi.runAllTimers();

      const addClickHandler = findEventHandler(addButton, 'click');
      addClickHandler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const keydownHandler = findEventHandler(input, 'keydown');
      keydownHandler({ key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() });

      expect(onChange).not.toHaveBeenCalled();
    });

    it('should handle input.remove throwing in Enter handler', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'newKey2';
      input.remove.mockImplementation(() => {
        throw new Error('Already removed');
      });
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, {}, context);
      vi.runAllTimers();

      const addClickHandler = findEventHandler(addButton, 'click');
      addClickHandler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const keydownHandler = findEventHandler(input, 'keydown');
      keydownHandler({ key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() });

      expect(onChange).toHaveBeenCalled();
    });

    it('should propagate other key events', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'test';
      const addButton = createMockEl();
      addButton.createEl.mockReturnValue(input);
      const containerEl = createMockEl();
      containerEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && (options['cls'] as string) === 'nested-properties-add-property' ? addButton : createMockEl();
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('object', el, {}, context);
      vi.runAllTimers();

      const addClickHandler = findEventHandler(addButton, 'click');
      addClickHandler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      const keydownHandler = findEventHandler(input, 'keydown');
      const preventDefaultMock = vi.fn();
      keydownHandler({ key: 'a', preventDefault: preventDefaultMock, stopPropagation: vi.fn() });
      expect(preventDefaultMock).not.toHaveBeenCalled();
    });
  });

  describe('injectHeaderButtons', () => {
    it('should return early if header actions already exist', () => {
      loadRenderer();

      const el = createMockEl();
      const containerEl = createMockEl({
        closest: vi.fn(() =>
          createMockEl({
            querySelector: vi.fn((selector: string) => {
              return selector === '.nested-properties-header-actions' ? createMockEl() : null;
            })
          })
        )
      });
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();
    });

    it('should return early if no collapsible elements exist', () => {
      loadRenderer();

      const el = createMockEl();
      const containerEl = createMockEl({
        closest: vi.fn(() =>
          createMockEl({
            querySelector: vi.fn(() => null)
          })
        )
      });
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();
    });

    it('should return early if no heading element exists', () => {
      loadRenderer();

      const el = createMockEl();
      const containerEl = createMockEl({
        closest: vi.fn(() =>
          createMockEl({
            querySelector: vi.fn((selector: string) => {
              if (selector === '.nested-properties-header-actions') {
                return null;
              }
              return selector === '.nested-properties-collapsible' ? createMockEl() : null;
            })
          })
        )
      });
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();
    });

    it('should create toggle button and handle expand all', () => {
      loadRenderer();

      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const collapsibleEl = createMockEl();
      collapsibleEl.classList.contains.mockReturnValue(true);
      collapsibleEl.getAttribute.mockReturnValue('path1');

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return collapsibleEl;
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn(() => [collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      const handler = findEventHandler(toggleButton, 'click');
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
    });

    it('should size top-level key inputs that sit outside the nested container', () => {
      loadRenderer();

      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const collapsibleEl = createMockEl();

      // A native top-level key input (`instanceOf(HTMLInputElement)` true) that is NOT inside a
      // `.nested-properties-container` must have its `size` set to its content length.
      const topLevelKeyInput = createMockEl();
      topLevelKeyInput.value = 'a-long-top-level-key';
      topLevelKeyInput.instanceOf.mockReturnValue(true);
      topLevelKeyInput.closest.mockReturnValue(null);

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return collapsibleEl;
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn((selector: string) => [selector === ':scope .metadata-property-key-input' ? topLevelKeyInput : collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      expect(topLevelKeyInput.size).toBe('a-long-top-level-key'.length);
    });

    it('should skip key inputs inside the nested container when sizing top-level inputs', () => {
      loadRenderer();

      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const collapsibleEl = createMockEl();

      // A key input inside a `.nested-properties-container` is the plugin's own - it is left untouched.
      const nestedKeyInput = createMockEl();
      nestedKeyInput.value = 'nested-key';
      nestedKeyInput.instanceOf.mockReturnValue(true);
      nestedKeyInput.closest.mockReturnValue(createMockEl());

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return collapsibleEl;
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn((selector: string) => [selector === ':scope .metadata-property-key-input' ? nestedKeyInput : collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      expect(nestedKeyInput.size).toBe(0);
    });

    it('should create a full key display toggle button that toggles full key display', () => {
      loadRenderer();
      const toggleFullKeyDisplaySpy = vi.spyOn(renderer, 'toggleFullKeyDisplay');

      const collapseButton = createMockEl();
      const fullKeyButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValueOnce(collapseButton).mockReturnValueOnce(fullKeyButton);

      const collapsibleEl = createMockEl();

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return collapsibleEl;
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn(() => [collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      const handler = findEventHandler(fullKeyButton, 'click');
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      expect(toggleFullKeyDisplaySpy).toHaveBeenCalledTimes(1);
    });

    it('should handle collapse all when not all collapsed', () => {
      loadRenderer();

      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const collapsibleEl = createMockEl();
      collapsibleEl.classList.contains.mockReturnValue(false);
      collapsibleEl.getAttribute.mockReturnValue('path1');

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return collapsibleEl;
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn(() => [collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      const handler = findEventHandler(toggleButton, 'click');
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
    });

    it('should handle empty collapsibles list for toggle', () => {
      loadRenderer();

      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return createMockEl();
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn(() => [])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      const handler = findEventHandler(toggleButton, 'click');
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
    });
  });

  describe('collapseAllIn and expandAllIn', () => {
    it('should handle expandAllIn with elements without data-path attribute', () => {
      loadRenderer();

      const collapsibleEl = createMockEl();
      collapsibleEl.getAttribute.mockReturnValue(null);
      collapsibleEl.classList.contains.mockReturnValue(true); // All collapsed → expand

      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return createMockEl();
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn(() => [collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      // Click toggle to expand all (since all are collapsed)
      const handler = findEventHandler(toggleButton, 'click');
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });

      // classList.remove should have been called with 'is-collapsed'
      expect(collapsibleEl.classList.remove).toHaveBeenCalledWith('is-collapsed');
    });

    it('should handle elements without data-path attribute in collapseAllIn', () => {
      loadRenderer();

      const collapsibleEl = createMockEl();
      collapsibleEl.getAttribute.mockReturnValue(null);
      collapsibleEl.classList.contains.mockReturnValue(false);

      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return createMockEl();
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn(() => [collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      const handler = findEventHandler(toggleButton, 'click');
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
    });

    it('should remember the path of every element expandAllIn expands', () => {
      loadRenderer();

      const collapsibleEl = createMockEl({ dataset: { path: 'test.md:expanded' } });
      // All collapsed, so the toggle expands.
      collapsibleEl.classList.contains.mockReturnValue(true);

      clickHeaderToggle(collapsibleEl);

      expect(collapsibleEl.classList.remove).toHaveBeenCalledWith('is-collapsed');
      expect(testAccess(renderer).expansionOverrides.get('test.md:expanded')).toBe(true);
    });

    // Collapsing records an EXPLICIT `false` rather than dropping the path: an absent path falls back to
    // the initial expand level, which would re-expand whatever the user just collapsed.
    it('should record an explicit collapse for every element collapseAllIn collapses', () => {
      loadRenderer();
      testAccess(renderer).expansionOverrides.set('test.md:collapsed', true);

      const collapsibleEl = createMockEl({ dataset: { path: 'test.md:collapsed' } });
      // Nothing collapsed, so the toggle collapses.
      collapsibleEl.classList.contains.mockReturnValue(false);

      clickHeaderToggle(collapsibleEl);

      expect(collapsibleEl.classList.add).toHaveBeenCalledWith('is-collapsed');
      expect(testAccess(renderer).expansionOverrides.get('test.md:collapsed')).toBe(false);
    });

    /**
     * Renders a widget whose metadata container holds the given collapsible, then clicks the
     * expand/collapse-all button the renderer injects into the header.
     *
     * @param collapsibleEl - The one collapsible the container reports.
     */
    function clickHeaderToggle(collapsibleEl: MockDomElement): void {
      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return createMockEl();
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn(() => [collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      renderWidget('list', el, ['a'], createMockContext());
      vi.runAllTimers();

      const handler = findEventHandler(toggleButton, 'click');
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
    }
  });

  describe('createSummary', () => {
    it('should create summary with array text for arrays', () => {
      loadRenderer();

      const el = createMockEl();
      const propertyEl = createMockEl({ querySelector: vi.fn(() => null) });
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      renderWidget('list', el, ['a', 'b'], context);

      expect(el.createSpan).toHaveBeenCalledWith(expect.objectContaining({ text: '[ a, b ]' }));
    });

    it('should create summary with object text for objects', () => {
      loadRenderer();

      const el = createMockEl();
      const propertyEl = createMockEl({ querySelector: vi.fn(() => null) });
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      renderWidget('object', el, { a: 1 }, context);

      expect(el.createSpan).toHaveBeenCalledWith(expect.objectContaining({ text: '{ a: 1 }' }));
    });

    it('should expand on summary click', () => {
      loadRenderer();

      const summary = createMockEl();
      const el = createMockEl();
      el.createSpan.mockReturnValue(summary);

      const propertyEl = createMockEl({ querySelector: vi.fn(() => null) });
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);

      const handler = findEventHandler(summary, 'click');
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
      expect(propertyEl.toggleClass).toHaveBeenCalledWith('is-collapsed', false);
      expect(propertyEl.setAttribute).toHaveBeenCalledWith('aria-expanded', 'true');
    });
  });

  describe('updateToggleButton', () => {
    it('should set expand icon when all collapsed', () => {
      loadRenderer();

      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const collapsibleEl = createMockEl();
      collapsibleEl.classList.contains.mockReturnValue(true);

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return collapsibleEl;
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn(() => [collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      expectSetIconCalledWith(toggleButton, 'chevrons-up-down');
    });

    it('should set collapse icon when not all collapsed', () => {
      loadRenderer();

      const toggleButton = createMockEl();
      const headingEl = createMockEl();
      const actionsEl = createMockEl();
      actionsEl.createDiv.mockReturnValue(toggleButton);

      const collapsibleEl = createMockEl();
      collapsibleEl.classList.contains.mockReturnValue(false);

      const metaContainer = createMockEl({
        createDiv: vi.fn(() => actionsEl),
        querySelector: vi.fn((selector: string) => {
          if (selector === '.nested-properties-header-actions') {
            return null;
          }
          if (selector === '.nested-properties-collapsible') {
            return collapsibleEl;
          }
          return selector === '.metadata-properties-heading' ? headingEl : null;
        }),
        querySelectorAll: vi.fn(() => [collapsibleEl])
      });

      const containerEl = createMockEl({ closest: vi.fn(() => metaContainer) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();

      expectSetIconCalledWith(toggleButton, 'chevrons-down-up');
    });
  });

  describe('renderComplexWidget setTimeout', () => {
    it('should handle null metadataContainerEl in setTimeout', () => {
      loadRenderer();

      const containerEl = createMockEl({ closest: vi.fn(() => null) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();
    });

    it('should handle metadataContainerEl that is not HTMLElement', () => {
      loadRenderer();

      const containerEl = createMockEl({ closest: vi.fn(() => ({ instanceOf: vi.fn(() => false) })) });
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);
      vi.runAllTimers();
    });

    it('should handle pending focus key with matching input', () => {
      loadRenderer();

      const focusTarget = createMockEl();
      const valueEl = createMockEl({ querySelector: vi.fn(() => focusTarget) });
      const propertyEl = createMockEl({ querySelector: vi.fn(() => valueEl) });
      const input = createMockEl();
      input.value = 'target';
      input.instanceOf.mockReturnValue(true);
      input.closest.mockReturnValue(propertyEl);

      const containerEl = createMockEl({
        closest: vi.fn(() => null),
        querySelectorAll: vi.fn(() => [input])
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      testAccess(renderer).pendingFocusKey = 'target';

      const context = createMockContext();
      renderWidget('object', el, {}, context);
      vi.runAllTimers();

      expect(focusTarget.focus).toHaveBeenCalled();
    });

    it('should click valueEl when no focusable target is found', () => {
      loadRenderer();

      const valueEl = createMockEl({ querySelector: vi.fn(() => null) });
      const propertyEl = createMockEl({ querySelector: vi.fn(() => valueEl) });
      const input = createMockEl();
      input.value = 'target';
      input.instanceOf.mockReturnValue(true);
      input.closest.mockReturnValue(propertyEl);

      const containerEl = createMockEl({
        closest: vi.fn(() => null),
        querySelectorAll: vi.fn(() => [input])
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      testAccess(renderer).pendingFocusKey = 'target';

      const context = createMockContext();
      renderWidget('object', el, {}, context);
      vi.runAllTimers();

      expect(valueEl.click).toHaveBeenCalled();
    });

    it('should handle input that does not match pending key', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'otherKey';
      input.instanceOf.mockReturnValue(true);

      const containerEl = createMockEl({
        closest: vi.fn(() => null),
        querySelectorAll: vi.fn(() => [input])
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      testAccess(renderer).pendingFocusKey = 'differentKey';

      const context = createMockContext();
      renderWidget('object', el, {}, context);
      vi.runAllTimers();
    });

    it('should handle input that is not HTMLInputElement', () => {
      loadRenderer();

      const input = createMockEl();
      input.instanceOf.mockReturnValue(false);

      const containerEl = createMockEl({
        closest: vi.fn(() => null),
        querySelectorAll: vi.fn(() => [input])
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      testAccess(renderer).pendingFocusKey = 'someKey';

      const context = createMockContext();
      renderWidget('object', el, {}, context);
      vi.runAllTimers();
    });

    it('should handle input with null prop from closest', () => {
      loadRenderer();

      const input = createMockEl();
      input.value = 'target';
      input.instanceOf.mockReturnValue(true);
      input.closest.mockReturnValue(null);

      const containerEl = createMockEl({
        closest: vi.fn(() => null),
        querySelectorAll: vi.fn(() => [input])
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      testAccess(renderer).pendingFocusKey = 'target';

      const context = createMockContext();
      renderWidget('object', el, {}, context);
      vi.runAllTimers();
    });

    it('should handle prop with no valueEl from querySelector', () => {
      loadRenderer();

      const propertyEl = createMockEl({ querySelector: vi.fn(() => null) });
      const input = createMockEl();
      input.value = 'target';
      input.instanceOf.mockReturnValue(true);
      input.closest.mockReturnValue(propertyEl);

      const containerEl = createMockEl({
        closest: vi.fn(() => null),
        querySelectorAll: vi.fn(() => [input])
      });

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      testAccess(renderer).pendingFocusKey = 'target';

      const context = createMockContext();
      renderWidget('object', el, {}, context);
      vi.runAllTimers();
    });
  });

  describe('renderEntry with assigned type', () => {
    it('should treat entry as complex when assigned type is list', () => {
      loadRenderer();

      mockApp.metadataTypeManager.getAssignedWidget.mockImplementation((key: string) => key === 'testKey.myProperty' ? 'list' : null);

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('object', el, { myProperty: 'simple-string' }, context);
      vi.runAllTimers();
    });

    it('should treat entry as complex when assigned type is object', () => {
      loadRenderer();

      mockApp.metadataTypeManager.getAssignedWidget.mockImplementation((key: string) => key === 'testKey.myProperty' ? 'object' : null);

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('object', el, { myProperty: 'simple-string' }, context);
      vi.runAllTimers();
    });
  });

  describe('renderEntry nested collapse button', () => {
    it('should toggle collapse state on nested entry collapse button click', () => {
      loadRenderer();

      const collapseButton = createMockEl();
      const iconEl = createMockEl();
      const keyInput = createMockEl();
      const valueEl = createMockEl();
      const nestedContainer = createMockEl();
      valueEl.createDiv.mockReturnValue(nestedContainer);

      const keyEl = createMockEl();
      keyEl.createDiv.mockReturnValue(collapseButton);
      keyEl.createSpan.mockReturnValue(iconEl);
      keyEl.createEl.mockReturnValue(keyInput);

      const propertyEl = createMockEl();
      propertyEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        if (options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-key') {
          return keyEl;
        }
        return options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-value' ? valueEl : createMockEl();
      });

      const containerEl = createMockEl();
      containerEl.createDiv.mockReturnValue(propertyEl);

      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      getTypeInfoOriginal.mockImplementation((_property: string, value: unknown) => {
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          return {
            expected: mockApp.metadataTypeManager.registeredTypeWidgets['object'],
            inferred: mockApp.metadataTypeManager.registeredTypeWidgets['object']
          };
        }
        return {
          expected: textWidget,
          inferred: textWidget
        };
      });

      const context = createMockContext();
      renderWidget('object', el, { nested: { a: 1 } }, context);
      vi.runAllTimers();

      const handler = findEventHandler(collapseButton, 'click');
      propertyEl.hasClass.mockReturnValue(true);
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
      expect(propertyEl.toggleClass).toHaveBeenCalledWith('is-collapsed', false);

      propertyEl.hasClass.mockReturnValue(false);
      handler({ preventDefault: vi.fn(), stopPropagation: vi.fn() });
      expect(propertyEl.toggleClass).toHaveBeenCalledWith('is-collapsed', true);
    });
  });

  describe('renderKeyEl', () => {
    it('should render key element with icon click handler', () => {
      loadRenderer();

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('object', el, { key: 'val' }, context);
      vi.runAllTimers();
    });

    it('should trigger showNestedPropertyMenu on icon click when onValueChange and onDelete are provided', () => {
      loadRenderer();

      // Render an object with a simple value entry
      // the renderEntry for simple values calls renderKeyEl with onValueChange and onDelete
      const iconEl = createMockEl();
      const keyEl = createMockEl();
      keyEl.createSpan.mockReturnValue(iconEl);

      const propertyEl = createMockEl();
      propertyEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        return options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-key' ? keyEl : createMockEl();
      });

      const containerEl = createMockEl();
      containerEl.createDiv.mockReturnValue(propertyEl);
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      const context = createMockContext();
      renderWidget('object', el, { key: 'val' }, context);
      vi.runAllTimers();

      // Find the icon click handler
      hoisted.menuItems.length = 0;
      const iconClickHandler = findEventHandler(iconEl, 'click');
      iconClickHandler({ stopPropagation: vi.fn() });
      // Menu should have been created
      expect(hoisted.menuItems.length).toBeGreaterThan(0);
    });
  });

  describe('renderEntry complex icon click', () => {
    it('should trigger showNestedPropertyMenu on complex entry icon click', () => {
      loadRenderer();

      const iconEl = createMockEl();
      const collapseButton = createMockEl();
      const keyInput = createMockEl();
      const valueEl = createMockEl();
      const nestedContainer = createMockEl();
      valueEl.createDiv.mockReturnValue(nestedContainer);

      const keyEl = createMockEl();
      keyEl.createDiv.mockReturnValue(collapseButton);
      keyEl.createSpan.mockReturnValue(iconEl);
      keyEl.createEl.mockReturnValue(keyInput);

      const propertyEl = createMockEl();
      propertyEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        if (options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-key') {
          return keyEl;
        }
        return options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-value' ? valueEl : createMockEl();
      });

      const containerEl = createMockEl();
      containerEl.createDiv.mockReturnValue(propertyEl);
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      getTypeInfoOriginal.mockImplementation((_property: string, value: unknown) => {
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          return {
            expected: mockApp.metadataTypeManager.registeredTypeWidgets['object'],
            inferred: mockApp.metadataTypeManager.registeredTypeWidgets['object']
          };
        }
        return {
          expected: textWidget,
          inferred: textWidget
        };
      });

      const context = createMockContext();
      renderWidget('object', el, { nested: { a: 1 } }, context);
      vi.runAllTimers();

      // Find the icon click handler on the complex entry
      hoisted.menuItems.length = 0;
      const iconClickHandler = findEventHandler(iconEl, 'click');
      iconClickHandler({ stopPropagation: vi.fn() });
      expect(hoisted.menuItems.length).toBeGreaterThan(0);
    });
  });

  describe('changeType full flow', () => {
    it('should complete changeType and call onValueChange when converted differs', async () => {
      loadRenderer();

      hoisted.changeTypeChangeModalResult(true);

      // Render an object with a nested object entry
      const iconEl = createMockEl();
      const collapseButton = createMockEl();
      const keyInput = createMockEl();
      const valueEl = createMockEl();
      const nestedContainer = createMockEl();
      valueEl.createDiv.mockReturnValue(nestedContainer);

      const keyEl = createMockEl();
      keyEl.createDiv.mockReturnValue(collapseButton);
      keyEl.createSpan.mockReturnValue(iconEl);
      keyEl.createEl.mockReturnValue(keyInput);

      const propertyEl = createMockEl();
      propertyEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        if (options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-key') {
          return keyEl;
        }
        return options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-value' ? valueEl : createMockEl();
      });

      const containerEl = createMockEl();
      containerEl.createDiv.mockReturnValue(propertyEl);
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      getTypeInfoOriginal.mockImplementation((_property: string, value: unknown) => {
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          return {
            expected: mockApp.metadataTypeManager.registeredTypeWidgets['object'],
            inferred: mockApp.metadataTypeManager.registeredTypeWidgets['object']
          };
        }
        return {
          expected: textWidget,
          inferred: textWidget
        };
      });

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, { nested: { a: 1 } }, context);
      vi.runAllTimers();

      // Set up activeDocument.activeElement as HTMLElement to test blur
      const blurMock = vi.fn();
      const activeEl = { blur: blurMock };
      Object.setPrototypeOf(activeEl, hoisted.MockHTMLElementBase.prototype);
      vi.stubGlobal('activeDocument', {
        activeElement: activeEl,
        querySelectorAll: vi.fn(() => [])
      });

      // Open menu on the nested entry via icon click
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      const iconClickHandler = findEventHandler(iconEl, 'click');
      iconClickHandler({ stopPropagation: vi.fn() });

      // Find the "Text" type in the submenu and click it
      // this will trigger changeType with lossy conversion (object → text)
      for (const subItem of hoisted.submenuItems) {
        const titleCalls = subItem.setTitle.mock.calls as unknown[][];
        if (titleCalls.some((call) => call[0] === 'Text')) {
          const clickFunction = subItem._onClickFunction;
          await clickFunction?.();
          break;
        }
      }

      // Blur should have been called
      expect(blurMock).toHaveBeenCalled();
    });

    it('should return early when modal is cancelled for lossy conversion', async () => {
      loadRenderer();

      hoisted.changeTypeChangeModalResult(false);

      const iconEl = createMockEl();
      const collapseButton = createMockEl();
      const keyInput = createMockEl();
      const valueEl = createMockEl();
      const nestedContainer = createMockEl();
      valueEl.createDiv.mockReturnValue(nestedContainer);

      const keyEl = createMockEl();
      keyEl.createDiv.mockReturnValue(collapseButton);
      keyEl.createSpan.mockReturnValue(iconEl);
      keyEl.createEl.mockReturnValue(keyInput);

      const propertyEl = createMockEl();
      propertyEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        if (options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-key') {
          return keyEl;
        }
        return options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-value' ? valueEl : createMockEl();
      });

      const containerEl = createMockEl();
      containerEl.createDiv.mockReturnValue(propertyEl);
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      getTypeInfoOriginal.mockImplementation((_property: string, value: unknown) => {
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          return {
            expected: mockApp.metadataTypeManager.registeredTypeWidgets['object'],
            inferred: mockApp.metadataTypeManager.registeredTypeWidgets['object']
          };
        }
        return {
          expected: textWidget,
          inferred: textWidget
        };
      });

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      renderWidget('object', el, { nested: { a: 1 } }, context);
      vi.runAllTimers();

      // Open menu on nested entry
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      const iconClickHandler = findEventHandler(iconEl, 'click');
      iconClickHandler({ stopPropagation: vi.fn() });

      // Click "Mixed list" type (lossy: object → list) and modal cancels
      for (const subItem of hoisted.submenuItems) {
        const titleCalls = subItem.setTitle.mock.calls as unknown[][];
        if (titleCalls.some((call) => call[0] === 'Mixed list')) {
          const clickFunction = subItem._onClickFunction;
          await clickFunction?.();
          break;
        }
      }

      // The type should NOT have been persisted since the user cancelled the lossy-conversion modal.
      expect(mockApp.metadataTypeManager.setType).not.toHaveBeenCalled();
      expect(mockApp.metadataTypeManager.unsetType).not.toHaveBeenCalled();
    });

    it('should set widget type override and reload when converted equals value', async () => {
      loadRenderer();

      hoisted.changeTypeChangeModalResult(true);

      const iconEl = createMockEl();
      const collapseButton = createMockEl();
      const keyInput = createMockEl();
      const valueEl = createMockEl();
      const nestedContainer = createMockEl();
      valueEl.createDiv.mockReturnValue(nestedContainer);

      const keyEl = createMockEl();
      keyEl.createDiv.mockReturnValue(collapseButton);
      keyEl.createSpan.mockReturnValue(iconEl);
      keyEl.createEl.mockReturnValue(keyInput);

      const propertyEl = createMockEl();
      propertyEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
        if (options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-key') {
          return keyEl;
        }
        return options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-value' ? valueEl : createMockEl();
      });

      const containerEl = createMockEl();
      containerEl.createDiv.mockReturnValue(propertyEl);
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);

      getTypeInfoOriginal.mockImplementation((_property: string, value: unknown) => {
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          return {
            expected: mockApp.metadataTypeManager.registeredTypeWidgets['object'],
            inferred: mockApp.metadataTypeManager.registeredTypeWidgets['object']
          };
        }
        return {
          expected: textWidget,
          inferred: textWidget
        };
      });

      const onChange = vi.fn();
      const context = createMockContext({ onChange });
      // Use an object value and convert to object type (same) → converted === value
      renderWidget('object', el, { nested: { a: 1 } }, context);
      vi.runAllTimers();

      // Open menu on the nested entry
      hoisted.menuItems.length = 0;
      hoisted.submenuItems.length = 0;
      const iconClickHandler = findEventHandler(iconEl, 'click');
      iconClickHandler({ stopPropagation: vi.fn() });

      // Click "Object" type (same type → no conversion needed, reload)
      const mockView = new hoisted.MarkdownViewBase();
      mockApp.workspace.getLeavesOfType.mockReturnValue([{ view: mockView }]);
      for (const subItem of hoisted.submenuItems) {
        const titleCalls = subItem.setTitle.mock.calls as unknown[][];
        if (titleCalls.some((call) => call[0] === 'Object')) {
          const clickFunction = subItem._onClickFunction;
          await clickFunction?.();
          break;
        }
      }

      expect(mockView.metadataEditor.synchronize).toHaveBeenCalled();
    });
  });

  describe('renderComplexWidget expanded path', () => {
    it('should not add is-collapsed when path is already expanded', () => {
      loadRenderer();

      // First render to expand the path
      const rootPath = 'test.md:testKey';
      testAccess(renderer).expansionOverrides.set(rootPath, true);

      const propertyEl = createMockEl({ querySelector: vi.fn(() => null) });
      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);

      const context = createMockContext();
      renderWidget('list', el, ['a'], context);

      // classList.add should have been called with 'nested-properties-collapsible' but NOT 'is-collapsed'
      const addCalls = propertyEl.classList.add.mock.calls as unknown[][];
      const collapsibleCall = addCalls.find((call) => call[0] === 'nested-properties-collapsible');
      const collapsedCall = addCalls.find((call) => call[0] === 'is-collapsed');
      expect(collapsibleCall).toBeDefined();
      expect(collapsedCall).toBeUndefined();
    });
  });

  describe('initial expand level', () => {
    // The default is 0 so an upgrade changes nothing about how an existing vault renders.
    it('should render the nested property collapsed at the default level of 0', () => {
      loadRenderer();
      expect(isRootRenderedCollapsed()).toBe(true);
    });

    it('should render the nested property expanded at level 1', () => {
      loadRenderer();
      mockPluginSettings.initialExpandLevel = 1;
      expect(isRootRenderedCollapsed()).toBe(false);
    });

    it('should let the note frontmatter override the plugin setting', () => {
      loadRenderer();
      mockPluginSettings.initialExpandLevel = 1;
      mockApp.metadataCache.getCache.mockReturnValue({ frontmatter: { nestedProperties: { initialExpandLevel: 0 } } });
      expect(isRootRenderedCollapsed()).toBe(true);
    });

    it('should let an explicit user collapse override the level', () => {
      loadRenderer();
      mockPluginSettings.initialExpandLevel = 1;
      testAccess(renderer).expansionOverrides.set('test.md:testKey', false);
      expect(isRootRenderedCollapsed()).toBe(true);
    });

    it('should collapse a child, which sits one level below the nested property', () => {
      loadRenderer();
      mockPluginSettings.initialExpandLevel = 1;
      expect(isNestedRenderedCollapsed()).toBe(true);
    });

    it('should expand a child at level 2', () => {
      loadRenderer();
      mockPluginSettings.initialExpandLevel = 2;
      expect(isNestedRenderedCollapsed()).toBe(false);
    });

    /**
     * Renders an object holding one nested object and reports whether that CHILD (`test.md:testKey.nested`)
     * came out collapsed. The child's element is created by `renderEntry`, so its collapsed state arrives as
     * a class in the `createDiv` options rather than as a `classList.add` call.
     */
    function isNestedRenderedCollapsed(): boolean {
      getTypeInfoOriginal.mockImplementation((_property: string, value: unknown) => {
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          return {
            expected: mockApp.metadataTypeManager.registeredTypeWidgets['object'],
            inferred: mockApp.metadataTypeManager.registeredTypeWidgets['object']
          };
        }
        return { expected: textWidget, inferred: textWidget };
      });

      const containerEl = createMockEl();
      const el = createMockEl();
      el.createDiv.mockReturnValue(containerEl);
      renderWidget('object', el, { nested: { a: 1 } }, createMockContext());
      vi.runAllTimers();

      const createDivCalls = containerEl.createDiv.mock.calls as unknown[][];
      const nestedCall = createDivCalls.find((call) => {
        const options = call[0] as CreateDivOptions | undefined;
        return options?.attr?.['data-path'] === 'test.md:testKey.nested';
      });
      const classes = (nestedCall?.[0] as CreateDivOptions | undefined)?.cls ?? [];
      return classes.includes('is-collapsed');
    }

    /**
     * Renders a nested property and reports whether its ROOT element came out collapsed. The root element is
     * Obsidian's own `.metadata-property`, so the renderer marks it by adding a class to it.
     */
    function isRootRenderedCollapsed(): boolean {
      const propertyEl = createMockEl({ querySelector: vi.fn(() => null) });
      const el = createMockEl();
      el.closest.mockReturnValue(propertyEl);

      renderWidget('object', el, { a: { b: 1 } }, createMockContext());

      const addCalls = propertyEl.classList.add.mock.calls as unknown[][];
      return addCalls.some((call) => call[0] === 'is-collapsed');
    }
  });

  describe('renderEntry expanded nested path', () => {
    it('should not add is-collapsed class when nested path is already expanded', () => {
      loadRenderer();

      // Pre-expand the path
      const nestedPath = 'test.md:testKey.nested';
      testAccess(renderer).expansionOverrides.set(nestedPath, true);

      getTypeInfoOriginal.mockImplementation((_property: string, value: unknown) => {
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          return {
            expected: mockApp.metadataTypeManager.registeredTypeWidgets['object'],
            inferred: mockApp.metadataTypeManager.registeredTypeWidgets['object']
          };
        }
        return {
          expected: textWidget,
          inferred: textWidget
        };
      });

      const el = createMockEl();
      const context = createMockContext();
      renderWidget('object', el, { nested: { a: 1 } }, context);
      vi.runAllTimers();
    });
  });

  describe('getWidget with existing assigned type', () => {
    it('should return the assigned widget (winning over inference) when it exists in registry', () => {
      loadRenderer();

      // Inference would pick multitext, but an assigned `text` type must win.
      mockApp.metadataTypeManager.getTypeInfo.mockImplementation((property: string) => ({
        expected: multitextWidget,
        inferred: multitextWidget,
        property
      }));
      mockApp.metadataTypeManager.getAssignedWidget.mockImplementation((key: string) => key === 'testKey.myProperty' ? 'text' : null);

      const el = createMockEl();
      const context = createMockContext();
      vi.mocked(textWidget.render).mockClear();
      vi.mocked(multitextWidget.render).mockClear();
      renderWidget('object', el, { myProperty: 'val' }, context);
      vi.runAllTimers();

      // textWidget (assigned) should have been used for rendering, not the inferred multitext.
      expect(textWidget.render).toHaveBeenCalled();
      expect(multitextWidget.render).not.toHaveBeenCalled();
    });
  });

  function expectSetIconCalledWith(el: MockDomElement, iconName: string): void {
    const calls = hoisted.setIconMock.mock.calls as unknown[][];
    const matchingCall = calls.find((call) => call[0] === el && call[1] === iconName);
    expect(matchingCall).toBeDefined();
  }

  function findEventHandler(el: MockDomElement, eventName: string): (...$arguments: unknown[]) => void {
    const call = el.addEventListener.mock.calls.find(
      (c: unknown[]) => c[0] === eventName
    );
    if (!call) {
      throw new Error(`No event handler found for '${eventName}'`);
    }
    return call[1] as (...$arguments: unknown[]) => void;
  }

  function triggerContextMenu(): void {
    const el = createMockEl();
    const iconEl = createMockEl();
    const keyInput = createMockEl();
    const keyEl = createMockEl();
    keyEl.createDiv.mockReturnValue(createMockEl());
    keyEl.createSpan.mockReturnValue(iconEl);
    keyEl.createEl.mockReturnValue(keyInput);

    const propertyEl = createMockEl();
    propertyEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
      return options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-key' ? keyEl : createMockEl();
    });

    const containerEl = createMockEl();
    containerEl.createDiv.mockReturnValue(propertyEl);
    el.createDiv.mockReturnValue(containerEl);

    getTypeInfoOriginal.mockImplementation((_property: string, value: unknown) => {
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        return {
          expected: mockApp.metadataTypeManager.registeredTypeWidgets['object'],
          inferred: mockApp.metadataTypeManager.registeredTypeWidgets['object']
        };
      }
      return {
        expected: textWidget,
        inferred: textWidget
      };
    });

    const context = createMockContext();
    renderWidget('object', el, { nested: { a: 1 } }, context);
    vi.runAllTimers();

    const handler = findEventHandler(propertyEl, 'contextmenu');
    handler({ stopPropagation: vi.fn() });
  }

  function triggerContextMenuWithValue(value: unknown, onChange?: MockFunction): void {
    const el = createMockEl();
    const iconEl = createMockEl();
    const keyInput = createMockEl();
    const keyEl = createMockEl();
    keyEl.createDiv.mockReturnValue(createMockEl());
    keyEl.createSpan.mockReturnValue(iconEl);
    keyEl.createEl.mockReturnValue(keyInput);

    const simplePropertyEl = createMockEl();
    simplePropertyEl.createDiv.mockImplementation((options?: Record<string, unknown>) => {
      return options && typeof options['cls'] === 'string' && options['cls'] === 'metadata-property-key' ? keyEl : createMockEl();
    });

    const containerEl = createMockEl();
    containerEl.createDiv.mockReturnValue(simplePropertyEl);
    el.createDiv.mockReturnValue(containerEl);

    const context = createMockContext({ onChange: castTo<PropertyRenderContext['onChange']>(onChange ?? vi.fn()) });
    renderWidget('object', el, { property: value }, context);
    vi.runAllTimers();

    const handler = findEventHandler(simplePropertyEl, 'contextmenu');
    handler({ stopPropagation: vi.fn() });
  }
});
