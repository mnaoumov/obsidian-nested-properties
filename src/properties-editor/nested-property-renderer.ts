import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';
import type {
  MetadataEditorProperty,
  MultitextPropertyWidgetComponent,
  PropertyRenderContext,
  PropertyWidget,
  PropertyWidgetComponentBase
} from '@obsidian-typings/obsidian-public-latest';
import type { App } from 'obsidian';

import { AllWindowsEventComponent } from '@mnaoumov/obsidian-lib/components/all-windows-event-component';
import { ComponentEx } from '@mnaoumov/obsidian-lib/components/component-ex';
import { getAllDomWindows } from '@mnaoumov/obsidian-lib/workspace';
import {
  convertAsyncToSync,
  invokeAsyncSafely
} from '@mnaoumov/typescript-lib/async';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import {
  MarkdownView,
  Menu,
  setIcon
} from 'obsidian';

import type {
  NestedKeyCounts,
  NestedKeyPathSegment,
  NestedKeySuggestion
} from '../nested-values/nested-key-suggestions.ts';

import {
  countNestedKeys,
  getNestedKeySuggestions
} from '../nested-values/nested-key-suggestions.ts';
import {
  convertValue,
  formatValueSummary,
  isComplexValue,
  isLossyConversion,
  isSimpleArray
} from '../nested-values/value-utils.ts';
import { getInitialExpandLevel } from '../settings/nested-properties-note-settings.ts';
import { PluginSettingsComponent } from '../settings/plugin-settings-component.ts';
import { FloatingScrollbarComponent } from './floating-scrollbar.ts';
import { NestedPropertyKeyboardNavigator } from './keyboard-navigation.ts';
import { NestedKeySuggest } from './nested-key-suggest.ts';
import { MetadataTypeManagerGetTypeInfoPatchComponent } from './patches/metadata-type-manager-get-type-info-patch-component.ts';
import { MultiTextPropertyWidgetPatchComponent } from './patches/multi-text-property-widget-patch-component.ts';
import { TextPropertyWidgetPatchComponent } from './patches/text-property-widget-patch-component.ts';
import { UnknownWidgetRenderPatchComponent } from './patches/unknown-widget-render-patch-component.ts';
import { TypeChangeModal } from './type-change-modal.ts';

const LIST_WIDGET_TYPE = 'list';
const OBJECT_WIDGET_TYPE = 'object';
const FULL_KEY_DISPLAY_BODY_CLASS = 'nested-properties-full-key-display';

interface CreateSummaryParams {
  readonly onExpand: (this: void) => void;
  readonly parentEl: HTMLElement;
  readonly value: unknown;
}

interface InjectHeaderButtonsParams {
  readonly expansionOverrides: Map<string, boolean>;
  readonly metadataContainerEl: HTMLElement;
  readonly onToggleFullKeyDisplay: (this: void) => void;
}

interface NestedPropertyRendererComponentAddTypeSubmenuParams {
  readonly checkedType: string;
  readonly menu: Menu;
  readonly onValueChange: (this: void, newValue: unknown) => void;
  readonly title: string;
  readonly typeKey: string;
  readonly value: unknown;
}

interface NestedPropertyRendererComponentChangeTypeParams {
  readonly onValueChange: (this: void, newValue: unknown) => void;
  readonly typeKey: string;
  readonly value: unknown;
  readonly widget: PropertyWidget;
}

interface NestedPropertyRendererComponentConstructorParams {
  readonly app: App;
  readonly pluginSettingsComponent: PluginSettingsComponent;
}

interface NestedPropertyRendererComponentFocusConvertedListParams {
  readonly isNested: boolean;
  readonly metadataContainerEl: HTMLElement | null;
  readonly path: string;
  readonly property: MetadataEditorProperty | null;
}

interface NestedPropertyRendererComponentGetWidgetParams {
  readonly label: string;
  readonly path: string;
  readonly value: unknown;
}

interface NestedPropertyRendererComponentIsExpandedParams {
  readonly path: string;
  readonly sourcePath: string;
}

interface NestedPropertyRendererComponentRegisterCollapsibleRowParams {
  readonly path: string;
  readonly propertyEl: HTMLElement;
  readonly remove?: (this: void) => void;
}

interface NestedPropertyRendererComponentRemoveEntryParams {
  readonly onDelete: (this: void) => void;
  readonly parentPath: string;
}

interface NestedPropertyRendererComponentRenderArrayParams {
  readonly array: unknown[];
  readonly containerEl: HTMLElement;
  readonly context: PropertyRenderContext;
  readonly keyPath: readonly NestedKeyPathSegment[];
  readonly onArrayChange: (this: void, newValue: unknown) => void;
  readonly parentPath: string;
}

interface NestedPropertyRendererComponentRenderComplexWidgetParams {
  readonly context: PropertyRenderContext;
  readonly el: HTMLElement;
  readonly value: unknown;
  readonly widgetType: string;
}

interface NestedPropertyRendererComponentRenderEntryParams {
  readonly containerEl: HTMLElement;
  readonly context: PropertyRenderContext;
  readonly getValue: (this: void) => unknown;
  // The entry's own path from its top-level property, with list indices as numbers.
  readonly keyPath: readonly NestedKeyPathSegment[];
  readonly label: string;
  readonly onDelete: (this: void) => void;
  readonly onValueChange: (this: void, newValue: unknown) => void;
  readonly parentPath: string;
  readonly value: unknown;
}

interface NestedPropertyRendererComponentRenderKeyElParams {
  readonly getValue: (this: void) => unknown;
  readonly label: string;
  readonly onDelete: (this: void) => void;
  readonly onValueChange: (this: void, newValue: unknown) => void;
  readonly parentEl: HTMLElement;
  readonly path: string;
  readonly value: unknown;
}

interface NestedPropertyRendererComponentRenderNestedValueParams {
  readonly containerEl: HTMLElement;
  readonly context: PropertyRenderContext;
  readonly keyPath: readonly NestedKeyPathSegment[];
  readonly onValueChange: (this: void, newValue: unknown) => void;
  readonly path: string;
  readonly value: unknown;
}

interface NestedPropertyRendererComponentRenderObjectParams {
  readonly $object: GenericObject;
  readonly containerEl: HTMLElement;
  readonly context: PropertyRenderContext;
  readonly keyPath: readonly NestedKeyPathSegment[];
  readonly onValueChange: (this: void, newValue: unknown) => void;
  readonly parentPath: string;
}

interface NestedPropertyRendererComponentSetRowExpandedParams {
  readonly isExpanded: boolean;
  readonly path: string;
  readonly propertyEl: HTMLElement;
}

interface NestedPropertyRendererComponentShowNestedPropertyMenuParams {
  readonly $event: MouseEvent;
  readonly getValue: (this: void) => unknown;
  readonly label: string;
  readonly onDelete: (this: void) => void;
  readonly onValueChange: (this: void, newValue: unknown) => void;
  readonly path: string;
}

/**
 * A rendered property widget as Obsidian 1.16.0 has it: before a note closes, or a Bases cell takes another note,
 * every rendered widget is asked to finish an edit that is still open in a popover (a date picker). Obsidian calls
 * the method unconditionally, so a widget of this plugin must have it (issue #18).
 */
interface NestedPropertyWidgetComponent extends PropertyWidgetComponentBase {
  readonly finishPopoverEdit: (this: void) => void;
}

interface PendingFocus {
  readonly path: string;
  readonly shouldFocusValue: boolean;
}

// Obsidian's own widgets have the method only since 1.16.0.
interface PopoverEditablePropertyWidgetComponent extends PropertyWidgetComponentBase {
  readonly finishPopoverEdit?: () => void;
}

interface RenderAddItemButtonParams {
  readonly array: unknown[];
  readonly containerEl: HTMLElement;
  readonly onValueChange: (this: void, newValue: unknown) => void;
  readonly setPendingFocusIndex: (this: void, index: number) => void;
}

interface RenderAddPropertyButtonParams {
  readonly $object: GenericObject;
  readonly app: App;
  readonly containerEl: HTMLElement;
  readonly getKeySuggestions: (this: void, query: string) => NestedKeySuggestion[];
  readonly onValueChange: (this: void, newValue: unknown) => void;
  readonly setPendingFocusKey: (this: void, key: string) => void;
}

interface UpdateToggleButtonParams {
  readonly metadataContainerEl: HTMLElement;
  readonly toggleButton: HTMLElement;
}

export class NestedPropertyRendererComponent extends ComponentEx {
  private _listWidget?: PropertyWidget<MultitextPropertyWidgetComponent>;
  private _mixedListWidget?: PropertyWidget;
  private _objectWidget?: PropertyWidget;
  private readonly app: App;

  // The user's EXPLICIT expand/collapse choices, path -> isExpanded. A path that is absent has no user
  // opinion yet and falls back to the initial-expand-level default, so - unlike the plain `Set` this
  // replaced - absence no longer means "collapsed" (issue #12).
  private readonly expansionOverrides = new Map<string, boolean>();
  private floatingScrollbar?: FloatingScrollbarComponent;
  private isFullKeyDisplayEnabled = false;
  private readonly keyboardNavigator = new NestedPropertyKeyboardNavigator();
  private lastMenuCloseTime = 0;

  // The full path of each nested entry's render context. A top-level context carries the property key, but a
  // nested one carries only its own label, so a converted nested value is located through this map.
  private readonly nestedContextPaths = new WeakMap<PropertyRenderContext, string>();
  // The widgets of the plain values nested inside a property, by the property's render context.
  private readonly nestedWidgetComponents = new WeakMap<PropertyRenderContext, PopoverEditablePropertyWidgetComponent[]>();

  // A row to focus once the nested widget re-renders: a structural change (an added item, a removed entry)
  // replaces every nested row, so the row the keyboard was on is gone.
  private pendingFocus: null | PendingFocus = null;
  private pendingFocusKey: null | string = null;
  private readonly pluginSettingsComponent: PluginSettingsComponent;

  private get listWidget(): PropertyWidget<MultitextPropertyWidgetComponent> {
    return ensureNonNullable(this._listWidget);
  }

  private get mixedListWidget(): PropertyWidget {
    return ensureNonNullable(this._mixedListWidget);
  }

  private get objectWidget(): PropertyWidget {
    return ensureNonNullable(this._objectWidget);
  }

  public constructor(params: NestedPropertyRendererComponentConstructorParams) {
    super();
    this.app = params.app;
    this.pluginSettingsComponent = params.pluginSettingsComponent;
  }

  public override onload(): void {
    super.onload();
    this._mixedListWidget = {
      icon: 'lucide-list-tree',
      name: (): string => 'Mixed list',
      render: (el, value, context): PropertyWidgetComponentBase => this.renderComplexWidget({ context, el, value, widgetType: LIST_WIDGET_TYPE }),
      type: LIST_WIDGET_TYPE,
      validate: (value): boolean => Array.isArray(value)
    };

    this._objectWidget = {
      icon: 'lucide-braces',
      name: (): string => 'Object',
      render: (el, value, context): PropertyWidgetComponentBase => this.renderComplexWidget({ context, el, value, widgetType: OBJECT_WIDGET_TYPE }),
      type: OBJECT_WIDGET_TYPE,
      validate: (value): boolean => value !== null && typeof value === 'object' && !Array.isArray(value)
    };

    this.app.metadataTypeManager.registeredTypeWidgets[LIST_WIDGET_TYPE] = this.mixedListWidget;
    this.app.metadataTypeManager.registeredTypeWidgets[OBJECT_WIDGET_TYPE] = this.objectWidget;
    this._listWidget = this.app.metadataTypeManager.registeredTypeWidgets.multitext;

    this.addChild(new MultiTextPropertyWidgetPatchComponent(this.listWidget));
    this.addChild(
      new MetadataTypeManagerGetTypeInfoPatchComponent({
        listWidget: this.listWidget,
        metadataTypeManager: this.app.metadataTypeManager,
        mixedListWidget: this.mixedListWidget,
        objectWidget: this.objectWidget
      })
    );

    this.addChild(
      new TextPropertyWidgetPatchComponent({
        isEnabled: (): boolean => this.pluginSettingsComponent.settings.shouldConvertFlowCollections,
        onValueConverted: (context, el, convertedValue): void => {
          // Show the value that was just typed in full, rather than leaving it to a click to expand.
          const nestedPath = this.nestedContextPaths.get(context);
          const path = nestedPath ?? `${context.sourcePath}:${context.key}`;
          this.expansionOverrides.set(path, true);
          const metadataContainerEl = el.closest<HTMLElement>('.metadata-container');
          const isPlainList = isSimpleArray(convertedValue);
          // After the text widget has finished its commit (it sets its own text and blurs right after `onChange`).
          window.setTimeout(() => {
            const property = this.rerenderPropertyContaining(el, nestedPath === undefined ? convertedValue : null);
            if (isPlainList) {
              this.focusConvertedList({ isNested: nestedPath !== undefined, metadataContainerEl, path, property });
              return;
            }
            // When the redraw replaced the nested row that had the keyboard focus, the focus fell to the body; it
            // goes to the row's replacement. A focus the user moved elsewhere, say by clicking away, stays there.
            if (metadataContainerEl && isFocusLost()) {
              this.keyboardNavigator.focusRowByPath({ path, scopeEl: metadataContainerEl, shouldFocusValue: false });
            }
          }, 0);
        },
        textWidget: this.app.metadataTypeManager.getWidget('text')
      })
    );

    const unknownWidget = this.app.metadataTypeManager.getWidget('unknown');

    this.addChild(
      new UnknownWidgetRenderPatchComponent({
        listWidget: this.listWidget,
        mixedListWidget: this.mixedListWidget,
        objectWidget: this.objectWidget,
        unknownWidget
      })
    );

    this.register(() => {
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- Unregister widget on unload.
      delete this.app.metadataTypeManager.registeredTypeWidgets[LIST_WIDGET_TYPE];
      // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- Unregister widget on unload.
      delete this.app.metadataTypeManager.registeredTypeWidgets[OBJECT_WIDGET_TYPE];
      for (const el of activeDocument.querySelectorAll('.nested-properties-header-actions')) {
        el.remove();
      }
      for (const win of getAllDomWindows(this.app)) {
        win.document.body.removeClass(FULL_KEY_DISPLAY_BODY_CLASS);
      }
      this.reloadAllProperties();
    });

    this.isFullKeyDisplayEnabled = this.pluginSettingsComponent.settings.isFullKeyDisplayEnabled;

    const allWindowsEventComponent = this.addChild(new AllWindowsEventComponent(this.app));
    allWindowsEventComponent.registerAllWindowsHandler((win) => {
      this.applyFullKeyDisplayClass(win);
    });
    // The capture phase, so the nested tree sees a key before Obsidian's own row handlers do.
    allWindowsEventComponent.registerAllDocumentsDomEvent({
      callback: ($event) => {
        this.keyboardNavigator.handleKeydown($event);
      },
      options: { capture: true },
      type: 'keydown'
    });

    this.floatingScrollbar = this.addChild(new FloatingScrollbarComponent(this.app));
    this.reloadAllProperties();
  }

  public toggleFullKeyDisplay(): void {
    this.isFullKeyDisplayEnabled = !this.isFullKeyDisplayEnabled;
    for (const win of getAllDomWindows(this.app)) {
      this.applyFullKeyDisplayClass(win);
    }
    invokeAsyncSafely(() =>
      this.pluginSettingsComponent.editAndSave((settings) => {
        settings.isFullKeyDisplayEnabled = this.isFullKeyDisplayEnabled;
      })
    );
  }

  // Add a "Property type" submenu that lists every registered widget and persists the chosen type
  // under `typeKey`. The `reservedKeys` guard is intentionally omitted so `tags`/`aliases`/`cssclasses`
  // can be assigned to nested properties (Obsidian's own reserved-key handling for genuine top-level
  // properties is untouched - this menu only ever renders for nested entries).
  private addTypeSubmenu(params: NestedPropertyRendererComponentAddTypeSubmenuParams): void {
    const { checkedType, menu, onValueChange, title, typeKey, value } = params;
    menu.addItem((item) => {
      item.setTitle(title)
        .setIcon('lucide-info')
        .setSection('type');
      const submenu = item.setSubmenu();
      for (const widget of Object.values(this.app.metadataTypeManager.registeredTypeWidgets)) {
        submenu.addItem((subItem) => {
          subItem.setTitle(widget.name())
            .setIcon(widget.icon)
            .setChecked(widget.type === checkedType)
            .onClick(convertAsyncToSync(async () => {
              await this.changeType({ onValueChange, typeKey, value, widget });
            }));
        });
      }
    });
  }

  private applyFullKeyDisplayClass(win: Window): void {
    win.document.body.toggleClass(FULL_KEY_DISPLAY_BODY_CLASS, this.isFullKeyDisplayEnabled);
  }

  private async changeType(params: NestedPropertyRendererComponentChangeTypeParams): Promise<void> {
    const { onValueChange, typeKey, value, widget } = params;
    if (isLossyConversion({ targetType: widget.type, value })) {
      const modal = new TypeChangeModal(this.app, widget.name());
      modal.open();
      if (!await modal.waitForResult()) {
        return;
      }
    }

    blurActiveElement();

    // Persist to Obsidian's native `types.json`. When the chosen type matches what would be inferred
    // from the value anyway, unset the key instead so `types.json` stays free of redundant entries.
    const leaf = typeKey.slice(typeKey.lastIndexOf('.') + 1);
    const inferredType = this.app.metadataTypeManager.getTypeInfo(leaf, value).inferred.type;
    if (widget.type === inferredType) {
      await this.app.metadataTypeManager.unsetType(typeKey);
    } else {
      await this.app.metadataTypeManager.setType(typeKey, widget.type);
    }

    const converted = convertValue({ targetType: widget.type, value });
    if (converted === value) {
      this.reloadAllProperties();
    } else {
      onValueChange(converted);
    }
  }

  /**
   * Puts the focus into a list that a typed `[a, b]` or `[]` just became, ready for its next item, so a list is
   * filled from the keyboard alone. Only a focus the commit left on the property, or dropped to the body, moves; a
   * focus the user put elsewhere stays there.
   */
  /**
   * Builds what a nested object's new key input asks for its suggestions: the keys other notes use at the same
   * path, most used first, leaving out the keys the object already has.
   *
   * The whole vault's frontmatter is counted once, the first time the input asks, rather than at every render:
   * most nested objects are drawn without anyone adding a key to them.
   *
   * @param keyPath - The object's path from its top-level property.
   * @param $object - The object being edited.
   * @returns The suggestion source.
   */
  private createKeySuggestionSource(keyPath: readonly NestedKeyPathSegment[], $object: GenericObject): (this: void, query: string) => NestedKeySuggestion[] {
    let counts: NestedKeyCounts | null = null;
    return (query) => {
      counts ??= countNestedKeys(this.iterateNoteFrontmatter());
      return getNestedKeySuggestions({ counts, existingKeys: Object.keys($object), parentKeyPath: keyPath, query });
    };
  }

  private focusConvertedList(params: NestedPropertyRendererComponentFocusConvertedListParams): void {
    const { isNested, metadataContainerEl, path, property } = params;
    if (!property) {
      return;
    }

    if (!isFocusLost() && !property.containerEl.contains(activeDocument.activeElement)) {
      return;
    }

    if (!isNested) {
      // A top-level list is Obsidian's own List widget, which focuses its new-item input.
      property.focusValue('end');
      return;
    }

    if (metadataContainerEl) {
      this.keyboardNavigator.focusRowByPath({ path, scopeEl: metadataContainerEl, shouldFocusValue: true });
    }
  }

  // Resolve the persisted widget for a node, honouring the layered read order:
  // Per-index override (`versions.0.released`) -> collapsed per-field default (`versions.released`).
  // Returns null when nothing is assigned so the caller can fall back to value inference.
  private getAssignedWidgetForPath(path: string): null | PropertyWidget {
    const metadataTypeManager = this.app.metadataTypeManager;
    const itemType = metadataTypeManager.getAssignedWidget(getItemTypeKey(path));
    const fieldKey = getFieldTypeKey(path);
    const assignedType = itemType ?? (fieldKey ? metadataTypeManager.getAssignedWidget(fieldKey) : null);
    return assignedType ? (metadataTypeManager.registeredTypeWidgets[assignedType] ?? null) : null;
  }

  private getWidget(params: NestedPropertyRendererComponentGetWidgetParams): PropertyWidget {
    const { label, path, value } = params;
    // Keep the inference fallback keyed on the leaf `label` (not the dotted key): `.inferred` is
    // value-based and flows through the `getTypeInfo` patch, and it avoids a top-level property named
    // E.g. `released` bleeding its assigned type onto every nested `*.released`.
    return this.getAssignedWidgetForPath(path) ?? this.app.metadataTypeManager.getTypeInfo(label, value).inferred;
  }

  /**
   * Whether a node renders expanded: the user's explicit choice when they have made one, and otherwise the
   * initial expand level in force for the note (its own `nestedProperties.initialExpandLevel`, else the
   * plugin setting).
   */
  private isExpanded(params: NestedPropertyRendererComponentIsExpandedParams): boolean {
    const { path, sourcePath } = params;
    const expansionOverride = this.expansionOverrides.get(path);
    if (expansionOverride !== undefined) {
      return expansionOverride;
    }

    const initialExpandLevel = getInitialExpandLevel({
      app: this.app,
      fallbackLevel: this.pluginSettingsComponent.settings.initialExpandLevel,
      sourcePath
    });
    return getPathDepth(path) < initialExpandLevel;
  }

  private *iterateNoteFrontmatter(): Generator<GenericObject, void> {
    for (const file of this.app.vault.getMarkdownFiles()) {
      const frontmatter = this.app.metadataCache.getFileCache(file)?.frontmatter as GenericObject | undefined;
      if (frontmatter) {
        yield frontmatter;
      }
    }
  }

  private registerCollapsibleRow(params: NestedPropertyRendererComponentRegisterCollapsibleRowParams): void {
    const { path, propertyEl, remove } = params;
    this.keyboardNavigator.registerRow(propertyEl, {
      ...(remove && { remove }),
      setExpanded: (isExpanded) => {
        this.setRowExpanded({ isExpanded, path, propertyEl });
      }
    });
  }

  private reloadAllProperties(): void {
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      if (!(leaf.view instanceof MarkdownView)) {
        continue;
      }

      const data = leaf.view.metadataEditor.serialize();
      leaf.view.metadataEditor.synchronize({});
      leaf.view.metadataEditor.synchronize(data);
    }
  }

  /**
   * Removes an entry from the keyboard, and then puts the focus on its parent row once the tree has re-rendered.
   *
   * Obsidian does not redraw a property's value while the focus is inside it, so the focus leaves the row first,
   * exactly as the type change does.
   */
  private removeEntry(params: NestedPropertyRendererComponentRemoveEntryParams): void {
    const { onDelete, parentPath } = params;
    blurActiveElement();
    this.pendingFocus = { path: parentPath, shouldFocusValue: false };
    onDelete();
  }

  private renderArray(params: NestedPropertyRendererComponentRenderArrayParams): void {
    const { array, containerEl, context, keyPath, onArrayChange, parentPath } = params;
    for (const [index, item] of array.entries()) {
      this.renderEntry({
        containerEl,
        context,
        getValue: () => array[index],
        keyPath: [...keyPath, index],
        label: String(index),
        onDelete: () => {
          const newArray = array.filter((_, index_) => index_ !== index);
          onArrayChange(newArray);
        },
        onValueChange: (newValue: unknown) => {
          array[index] = newValue;
          onArrayChange([...array]);
        },
        parentPath,
        value: item
      });
    }
    renderAddItemButton({
      array,
      containerEl,
      onValueChange: onArrayChange,
      setPendingFocusIndex: (index) => {
        // The new item's value, ready to type into, as Obsidian's own Add property leaves its new key.
        this.pendingFocus = { path: `${parentPath}.${String(index)}`, shouldFocusValue: true };
      }
    });
  }

  private renderComplexWidget(params: NestedPropertyRendererComponentRenderComplexWidgetParams): NestedPropertyWidgetComponent {
    const { context, el, widgetType } = params;
    let value = params.value;
    if (widgetType === LIST_WIDGET_TYPE && !Array.isArray(value)) {
      value = [];
    } else if (widgetType === OBJECT_WIDGET_TYPE && (!isComplexValue(value) || Array.isArray(value))) {
      value = {};
    }

    // Own a private, deeply-cloned mutable model. Obsidian re-renders this widget only on structural
    // changes (add/remove key), NOT on in-place scalar edits, so the per-entry handlers below mutate
    // this shared model in place; a later structural write then spreads current values rather than a
    // stale render-time snapshot (issue #7). `structuredClone` (not JSON) preserves `Date`/`null`.
    // eslint-disable-next-line n/no-unsupported-features/node-builtins -- structuredClone is a Web/Electron API available in Obsidian's renderer; the rule wrongly flags it against the Node engines range.
    value = structuredClone(value);

    const rootPath = `${context.sourcePath}:${context.key}`;

    const propertyEl = el.closest('.metadata-property');
    if (propertyEl?.instanceOf(HTMLElement)) {
      const isExpanded = this.isExpanded({ path: rootPath, sourcePath: context.sourcePath });
      propertyEl.classList.add('nested-properties-collapsible');
      propertyEl.dataset['path'] = rootPath;
      if (!isExpanded) {
        propertyEl.classList.add('is-collapsed');
      }
      propertyEl.setAttribute('aria-expanded', String(isExpanded));
      this.registerCollapsibleRow({ path: rootPath, propertyEl });

      const existingIcon = propertyEl.querySelector(':scope .metadata-property-key .metadata-property-icon');
      if (existingIcon?.instanceOf(HTMLElement)) {
        setIcon(existingIcon, widgetType === LIST_WIDGET_TYPE ? 'lucide-list-tree' : 'lucide-braces');
      }

      const keyEl = propertyEl.querySelector(':scope .metadata-property-key');
      if (keyEl && !keyEl.querySelector('.nested-properties-collapse-btn')) {
        const collapseButton = createDiv('nested-properties-collapse-btn');
        setIcon(collapseButton, 'right-triangle');
        keyEl.insertBefore(collapseButton, keyEl.firstChild);
        collapseButton.addEventListener('click', ($event) => {
          $event.stopPropagation();
          $event.preventDefault();
          this.setRowExpanded({ isExpanded: propertyEl.hasClass('is-collapsed'), path: rootPath, propertyEl });
        });
      }

      // Size the native key input to its content so the full-key-display toggle (`width: auto`) can
      // expand it. Obsidian's default input width overrides `size` while the toggle is off, so this is
      // inert until the body class is present — mirroring the nested inputs in `renderKeyEl`.
      const keyInputEl = keyEl?.querySelector(':scope .metadata-property-key-input');
      if (keyInputEl?.instanceOf(HTMLInputElement)) {
        keyInputEl.size = Math.max(1, keyInputEl.value.length);
      }
    }

    if (propertyEl?.instanceOf(HTMLElement)) {
      createSummary({
        onExpand: () => {
          this.setRowExpanded({ isExpanded: true, path: rootPath, propertyEl });
        },
        parentEl: el,
        value
      });
    }

    const nestedWidgetComponents: PopoverEditablePropertyWidgetComponent[] = [];
    this.nestedWidgetComponents.set(context, nestedWidgetComponents);

    const containerEl = el.createDiv({ cls: 'nested-properties-container' });
    this.renderNestedValue({
      containerEl,
      context,
      keyPath: [context.key],
      onValueChange: (newValue: unknown) => {
        context.onChange(newValue);
      },
      path: rootPath,
      value
    });

    window.setTimeout(() => {
      const metadataContainerEl = containerEl.closest('.metadata-container');
      if (metadataContainerEl?.instanceOf(HTMLElement)) {
        injectHeaderButtons({
          expansionOverrides: this.expansionOverrides,
          metadataContainerEl,
          onToggleFullKeyDisplay: () => {
            this.toggleFullKeyDisplay();
          }
        });
        sizeTopLevelKeyInputs(metadataContainerEl);
      }

      if (this.pendingFocus) {
        const { path, shouldFocusValue } = this.pendingFocus;
        this.pendingFocus = null;
        const focusScopeEl = containerEl.closest<HTMLElement>('.metadata-container');
        if (focusScopeEl) {
          this.keyboardNavigator.focusRowByPath({ path, scopeEl: focusScopeEl, shouldFocusValue });
        }
      }

      if (this.pendingFocusKey) {
        const key = this.pendingFocusKey;
        this.pendingFocusKey = null;
        for (const input of containerEl.querySelectorAll(':scope .metadata-property-key-input')) {
          if (input.instanceOf(HTMLInputElement) && input.value === key) {
            const property = input.closest('.metadata-property');
            const valueEl = property?.querySelector(':scope > .metadata-property-value');
            if (valueEl?.instanceOf(HTMLElement)) {
              const focusTargetEl = valueEl.querySelector('input, textarea, [contenteditable]');
              if (focusTargetEl?.instanceOf(HTMLElement)) {
                focusTargetEl.focus();
              } else {
                valueEl.click();
              }
            }
            break;
          }
        }
      }
      this.floatingScrollbar?.update();
    }, 0);

    return {
      // A date edited inside the tree is written when the note closes, like one at the top level.
      finishPopoverEdit: (): void => {
        for (const nestedWidgetComponent of nestedWidgetComponents) {
          nestedWidgetComponent.finishPopoverEdit?.();
        }
      },
      // Obsidian's own row calls this for Enter or ArrowRight: the tree opens and its first row takes the focus.
      focus: (): void => {
        if (propertyEl?.instanceOf(HTMLElement)) {
          this.setRowExpanded({ isExpanded: true, path: rootPath, propertyEl });
        }
        this.keyboardNavigator.focusFirstStop(containerEl);
      },
      type: widgetType
    };
  }

  private renderEntry(params: NestedPropertyRendererComponentRenderEntryParams): void {
    const { containerEl, context, getValue, keyPath, label, onDelete, onValueChange, parentPath, value } = params;
    const path = `${parentPath}.${label}`;
    const assignedWidget = this.getAssignedWidgetForPath(path);
    const isComplex = assignedWidget?.type === LIST_WIDGET_TYPE || assignedWidget?.type === OBJECT_WIDGET_TYPE
      || (isComplexValue(value) && !isSimpleArray(value));

    if (isComplex) {
      const isExpanded = this.isExpanded({ path, sourcePath: context.sourcePath });
      const propertyEl = containerEl.createDiv({
        attr: { 'aria-expanded': String(isExpanded), 'data-path': path, 'tabindex': '0' },
        cls: ['metadata-property', 'nested-properties-collapsible', ...(isExpanded ? [] : ['is-collapsed'])]
      });
      this.registerCollapsibleRow({
        path,
        propertyEl,
        remove: () => {
          this.removeEntry({ onDelete, parentPath });
        }
      });
      propertyEl.addEventListener('contextmenu', ($event) => {
        $event.stopPropagation();
        this.showNestedPropertyMenu({ $event, getValue, label, onDelete, onValueChange, path });
      });

      const keyEl = propertyEl.createDiv({ cls: 'metadata-property-key' });

      const collapseButton = keyEl.createDiv({ cls: 'nested-properties-collapse-btn' });
      setIcon(collapseButton, 'right-triangle');
      collapseButton.addEventListener('click', ($event) => {
        $event.stopPropagation();
        $event.preventDefault();
        this.setRowExpanded({ isExpanded: propertyEl.hasClass('is-collapsed'), path, propertyEl });
      });

      const complexWidget = this.getWidget({ label, path, value });
      const iconEl = keyEl.createSpan({ cls: 'metadata-property-icon' });
      setIcon(iconEl, complexWidget.icon);
      iconEl.addEventListener('click', ($event) => {
        $event.stopPropagation();
        this.showNestedPropertyMenu({ $event, getValue, label, onDelete, onValueChange, path });
      });
      const keyInput = keyEl.createEl('input', {
        attr: { readonly: '', tabindex: '-1' },
        cls: 'metadata-property-key-input',
        value: label
      });
      keyInput.size = Math.max(1, label.length);

      const valueEl = propertyEl.createDiv({ cls: 'metadata-property-value' });
      createSummary({
        onExpand: () => {
          this.setRowExpanded({ isExpanded: true, path, propertyEl });
        },
        parentEl: valueEl,
        value
      });
      const nestedContainer = valueEl.createDiv({ cls: 'nested-properties-container' });
      this.renderNestedValue({ containerEl: nestedContainer, context, keyPath, onValueChange, path, value });
      return;
    }
    const propertyEl = containerEl.createDiv({ attr: { 'data-path': path, 'tabindex': '0' }, cls: 'metadata-property' });
    propertyEl.addEventListener('contextmenu', ($event) => {
      $event.stopPropagation();
      this.showNestedPropertyMenu({ $event, getValue, label, onDelete, onValueChange, path });
    });
    this.renderKeyEl({ getValue, label, onDelete, onValueChange, parentEl: propertyEl, path, value });

    const widget = this.getWidget({ label, path, value });
    const valueEl = propertyEl.createDiv({ cls: 'metadata-property-value' });
    valueEl.setAttr('data-property-type', widget.type);
    const entryContext: PropertyRenderContext = {
      app: context.app,
      // Like Obsidian's own row, a value that is done with (a text value committed with Enter) hands the focus
      // back to its own row, rather than to the top-level row the whole tree sits in.
      blur: () => {
        propertyEl.focus();
      },
      key: label,
      onChange: onValueChange,
      sourcePath: context.sourcePath
    };
    this.nestedContextPaths.set(entryContext, path);
    const rendered: PopoverEditablePropertyWidgetComponent = widget.render(valueEl, value, entryContext);
    this.nestedWidgetComponents.get(context)?.push(rendered);
    this.keyboardNavigator.registerRow(propertyEl, {
      focusValue: (mode) => {
        rendered.focus(mode);
      },
      remove: () => {
        this.removeEntry({ onDelete, parentPath });
      }
    });
  }

  private renderKeyEl(params: NestedPropertyRendererComponentRenderKeyElParams): void {
    const { getValue, label, onDelete, onValueChange, parentEl, path, value } = params;
    const keyEl = parentEl.createDiv({ cls: 'metadata-property-key' });

    const widget = this.getWidget({ label, path, value });
    const iconEl = keyEl.createSpan({ cls: 'metadata-property-icon' });
    setIcon(iconEl, widget.icon);
    iconEl.addEventListener('click', ($event) => {
      $event.stopPropagation();
      this.showNestedPropertyMenu({ $event, getValue, label, onDelete, onValueChange, path });
    });

    const keyInput = keyEl.createEl('input', {
      attr: { readonly: '', tabindex: '-1' },
      cls: 'metadata-property-key-input',
      value: label
    });
    keyInput.size = Math.max(1, label.length);
  }

  private renderNestedValue(params: NestedPropertyRendererComponentRenderNestedValueParams): void {
    const { containerEl, context, keyPath, onValueChange, path, value } = params;
    if (Array.isArray(value)) {
      this.renderArray({ array: value, containerEl, context, keyPath, onArrayChange: onValueChange, parentPath: path });
    } else {
      this.renderObject({ $object: value as GenericObject, containerEl, context, keyPath, onValueChange, parentPath: path });
    }
  }

  private renderObject(params: NestedPropertyRendererComponentRenderObjectParams): void {
    const { $object, containerEl, context, keyPath, onValueChange, parentPath } = params;
    for (const [key, value] of Object.entries($object)) {
      this.renderEntry({
        containerEl,
        context,
        getValue: () => $object[key],
        keyPath: [...keyPath, key],
        label: key,
        onDelete: () => {
          const newObject = { ...$object };
          // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- Need to delete the key.
          delete newObject[key];
          onValueChange(newObject);
        },
        onValueChange: (newValue: unknown) => {
          $object[key] = newValue;
          onValueChange({ ...$object });
        },
        parentPath,
        value
      });
    }
    renderAddPropertyButton({
      $object,
      app: this.app,
      containerEl,
      getKeySuggestions: this.createKeySuggestionSource(keyPath, $object),
      onValueChange,
      setPendingFocusKey: (key) => {
        this.pendingFocusKey = key;
      }
    });
  }

  /**
   * Re-renders the top-level property whose row holds `el`, from the value Obsidian now stores for it.
   *
   * Obsidian redraws a property's value only when its data changes from outside the Properties editor, never
   * after the editor's own `onChange`: its widgets never change a value's type, so they never needed to. A text
   * value converted into a nested one (issue #15) is saved as an object but would keep showing the typed text,
   * and a nested entry's in-place edit is not redrawn at all, so the row is redrawn here.
   *
   * @param el - An element inside the property.
   * @param topLevelValue - The value a top-level property was converted to, or `null` for a nested conversion.
   * @returns The redrawn property, or `null` when no Properties editor holds `el`.
   */
  private rerenderPropertyContaining(el: HTMLElement, topLevelValue: unknown): MetadataEditorProperty | null {
    if (!el.isConnected) {
      return null;
    }

    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
      if (!(leaf.view instanceof MarkdownView)) {
        continue;
      }

      const property = leaf.view.metadataEditor.rendered.find((candidate) => candidate.containerEl.contains(el));
      if (property) {
        if (topLevelValue !== null) {
          // Obsidian saves an empty list as an empty value, which it would draw as text again. The row keeps the
          // list that was typed, as Obsidian's own empty List property does, so its first item can be added.
          property.entry.value = topLevelValue;
        }
        // The redrawn nested widget updates the floating scrollbar itself, once it has laid out.
        property.renderProperty(property.entry, true);
        return property;
      }
    }

    return null;
  }

  /**
   * Expands or collapses a row, remembering the choice for its path.
   */
  private setRowExpanded(params: NestedPropertyRendererComponentSetRowExpandedParams): void {
    const { isExpanded, path, propertyEl } = params;
    setCollapsedState(propertyEl, !isExpanded);
    this.expansionOverrides.set(path, isExpanded);
    this.floatingScrollbar?.update();
  }

  private showNestedPropertyMenu(params: NestedPropertyRendererComponentShowNestedPropertyMenuParams): void {
    const { $event, getValue, label, onDelete, onValueChange, path } = params;
    const MENU_DELAY_IN_MILLISECONDS = 200;
    if (Date.now() - this.lastMenuCloseTime < MENU_DELAY_IN_MILLISECONDS) {
      return;
    }
    // Read the live value at menu-open time. In-place scalar edits do not re-render this widget, so the
    // render-time captured value would be stale for the Cut/Copy payload and the type submenu (issue #7).
    const value = getValue();
    const menu = new Menu();
    menu.onHide(() => {
      this.lastMenuCloseTime = Date.now();
    });
    menu.addSections(['type', 'action', '', 'danger']);
    const itemKey = getItemTypeKey(path);
    const fieldKey = getFieldTypeKey(path);
    const effectiveType = this.getWidget({ label, path, value }).type;
    if (fieldKey === null || fieldKey === itemKey) {
      this.addTypeSubmenu({
        checkedType: effectiveType,
        menu,
        onValueChange,
        title: 'Property type',
        typeKey: itemKey,
        value
      });
    } else {
      // Array-item field: offer both the shared per-field default and a per-item override.
      const inferredType = this.app.metadataTypeManager.getTypeInfo(label, value).inferred.type;
      const fieldAssignedType = this.app.metadataTypeManager.getAssignedWidget(fieldKey);
      this.addTypeSubmenu({
        checkedType: fieldAssignedType ?? inferredType,
        menu,
        onValueChange,
        title: 'Property type (all items)',
        typeKey: fieldKey,
        value
      });
      this.addTypeSubmenu({
        checkedType: effectiveType,
        menu,
        onValueChange,
        title: 'Property type (this item only)',
        typeKey: itemKey,
        value
      });
    }
    menu.addItem((item) => {
      item.setTitle('Cut')
        .setIcon('lucide-scissors')
        .setSection('action')
        .onClick(convertAsyncToSync(async () => {
          // eslint-disable-next-line n/no-unsupported-features/node-builtins -- navigator.clipboard is the Web Clipboard API, available in Obsidian's Electron renderer; the rule incorrectly flags it as a Node experimental builtin.
          await navigator.clipboard.writeText(JSON.stringify({ [label]: value }));
          onDelete();
        }));
    });
    menu.addItem((item) => {
      item.setTitle('Copy')
        .setIcon('lucide-copy')
        .setSection('action')
        .onClick(convertAsyncToSync(async () => {
          // eslint-disable-next-line n/no-unsupported-features/node-builtins -- navigator.clipboard is the Web Clipboard API, available in Obsidian's Electron renderer; the rule incorrectly flags it as a Node experimental builtin.
          await navigator.clipboard.writeText(JSON.stringify({ [label]: value }));
        }));
    });
    menu.addItem((item) => {
      item.setTitle('Paste')
        .setIcon('lucide-clipboard-paste')
        .setSection('action')
        .onClick(convertAsyncToSync(async () => {
          try {
            // eslint-disable-next-line n/no-unsupported-features/node-builtins -- navigator.clipboard is the Web Clipboard API, available in Obsidian's Electron renderer; the rule incorrectly flags it as a Node experimental builtin.
            const text = await navigator.clipboard.readText();
            const parsed = JSON.parse(text);
            if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
              const firstValue = Object.values(parsed as GenericObject)[0];
              if (firstValue !== undefined) {
                onValueChange(firstValue);
              }
            }
          } catch (error) {
            console.error(error);
          }
        }));
    });
    menu.addItem((item) => {
      item.dom.addClass('is-warning');
      item.setTitle('Remove')
        .setIcon('lucide-trash-2')
        .setSection('danger')
        .onClick(onDelete);
    });
    menu.showAtMouseEvent($event);
  }
}

// Obsidian does not redraw a property's value while the focus is inside it, so a structural change made from
// inside the tree moves the focus out first.
function blurActiveElement(): void {
  const focusedEl = activeDocument.activeElement;
  if (focusedEl?.instanceOf(HTMLElement)) {
    focusedEl.blur();
  }
}

function collapseAllIn(parentNode: ParentNode, expansionOverrides: Map<string, boolean>): void {
  for (const el of parentNode.querySelectorAll<HTMLElement>(':scope .nested-properties-collapsible')) {
    el.classList.add('is-collapsed');
    el.setAttribute('aria-expanded', 'false');
    const path = el.dataset['path'];
    if (path) {
      // An EXPLICIT collapse, not a deletion: absence now means "fall back to the initial expand level",
      // which would immediately re-expand whatever the user just collapsed.
      expansionOverrides.set(path, false);
    }
  }
}

function createSummary(params: CreateSummaryParams): void {
  const { onExpand, parentEl, value } = params;
  const summary = parentEl.createSpan({ cls: 'nested-properties-summary', text: formatValueSummary(value) });
  summary.addEventListener('click', ($event) => {
    $event.stopPropagation();
    $event.preventDefault();
    onExpand();
  });
}

function expandAllIn(parentNode: ParentNode, expansionOverrides: Map<string, boolean>): void {
  for (const el of parentNode.querySelectorAll<HTMLElement>(':scope .nested-properties-collapsible')) {
    el.classList.remove('is-collapsed');
    el.setAttribute('aria-expanded', 'true');
    const path = el.dataset['path'];
    if (path) {
      expansionOverrides.set(path, true);
    }
  }
}

// The collapsed per-field key: array indices are removed so a field's type applies to every item
// (e.g. `versions.0.released` and `versions.1.released` share `versions.released`). Returns null when
// the LAST segment is itself an index (the array-item node) - collapsing it would collide with the
// parent array's own key and make an item render with the array's type.
function getFieldTypeKey(path: string): null | string {
  const itemKey = getItemTypeKey(path);
  const lastSegment = itemKey.slice(itemKey.lastIndexOf('.') + 1);
  return /^\d+$/.test(lastSegment) ? null : itemKey.split('.').filter((segment) => !/^\d+$/.test(segment)).join('.');
}

// The persisted type key for an exact node: the plugin's dotted `path` with the leading
// `sourcePath:` dropped so the key is vault-global (matching Obsidian's flat `types.json`).
// `context.sourcePath` is vault-relative and never contains a colon, so the first `:` is safe to split on.
function getItemTypeKey(path: string): string {
  return path.slice(path.indexOf(':') + 1);
}

// How deep a node sits below the nested property itself: the root is 0, its own entries are 1, and so on.
// An array index is a segment like any other, so an array item sits one level below its array. Counted on
// the `sourcePath:`-stripped key, because a source path legitimately contains dots (`folder/note.md`).
function getPathDepth(path: string): number {
  return getItemTypeKey(path).split('.').length - 1;
}

function injectHeaderButtons(params: InjectHeaderButtonsParams): void {
  const { expansionOverrides, metadataContainerEl, onToggleFullKeyDisplay } = params;
  if (metadataContainerEl.querySelector('.nested-properties-header-actions') || !metadataContainerEl.querySelector('.nested-properties-collapsible')) {
    return;
  }

  const headingEl = metadataContainerEl.querySelector('.metadata-properties-heading');
  if (!headingEl) {
    return;
  }

  const actionsEl = metadataContainerEl.createDiv({ cls: 'nested-properties-header-actions' });
  headingEl.after(actionsEl);

  const toggleButton = actionsEl.createDiv({ cls: 'clickable-icon' });
  updateToggleButton({ metadataContainerEl, toggleButton });

  toggleButton.addEventListener('click', ($event) => {
    $event.stopPropagation();
    $event.preventDefault();
    const allCollapsibles = metadataContainerEl.querySelectorAll('.nested-properties-collapsible');
    const isAllCollapsed = allCollapsibles.length > 0 && [...allCollapsibles].every((el) => el.classList.contains('is-collapsed'));
    if (isAllCollapsed) {
      expandAllIn(metadataContainerEl, expansionOverrides);
    } else {
      collapseAllIn(metadataContainerEl, expansionOverrides);
    }
    updateToggleButton({ metadataContainerEl, toggleButton });
  });

  const fullKeyToggleButton = actionsEl.createDiv({ cls: 'clickable-icon nested-properties-full-key-toggle' });
  setIcon(fullKeyToggleButton, 'lucide-wrap-text');
  fullKeyToggleButton.setAttribute('aria-label', 'Toggle full key display');
  fullKeyToggleButton.addEventListener('click', ($event) => {
    $event.stopPropagation();
    $event.preventDefault();
    onToggleFullKeyDisplay();
  });
}

// The focus has fallen to the body, which is where it goes when the element holding it is removed.
function isFocusLost(): boolean {
  return activeDocument.activeElement === activeDocument.body;
}

function renderAddItemButton(params: RenderAddItemButtonParams): void {
  const { array, containerEl, onValueChange, setPendingFocusIndex } = params;
  // Reachable from the keyboard like Obsidian's own Add property button: Tab stops on it, Enter or Space presses it.
  const newItemButtonEl = containerEl.createDiv({ attr: { role: 'button', tabindex: '0' }, cls: 'nested-properties-add-item' });
  setIcon(newItemButtonEl, 'plus');
  newItemButtonEl.createSpan({ text: 'Add item' });
  newItemButtonEl.addEventListener('click', ($event) => {
    $event.stopPropagation();
    $event.preventDefault();
    // A click focuses the button, which sits inside the value Obsidian then declines to redraw.
    blurActiveElement();
    setPendingFocusIndex(array.length);
    onValueChange([...array, '']);
  });
}

function renderAddPropertyButton(params: RenderAddPropertyButtonParams): void {
  const { $object, app, containerEl, getKeySuggestions, onValueChange, setPendingFocusKey } = params;
  const newPropertyButtonEl = containerEl.createDiv({ attr: { role: 'button', tabindex: '0' }, cls: 'nested-properties-add-property' });
  setIcon(newPropertyButtonEl, 'plus');
  newPropertyButtonEl.createSpan({ text: 'Add property' });
  newPropertyButtonEl.addEventListener('click', ($event) => {
    $event.stopPropagation();
    $event.preventDefault();

    newPropertyButtonEl.empty();
    const input = newPropertyButtonEl.createEl('input', {
      attr: { placeholder: 'Property name', type: 'text' },
      cls: 'nested-properties-add-property-input'
    });
    // Picking a suggestion adds the key and moves on to its value, as picking one in Obsidian's own key input does.
    const keySuggest = new NestedKeySuggest({
      app,
      getSuggestions: getKeySuggestions,
      inputEl: input,
      onChoose: (): void => {
        input.remove();
        addKey(true);
      }
    });
    input.focus();

    function restoreButton(): void {
      keySuggest.close();
      newPropertyButtonEl.empty();
      setIcon(newPropertyButtonEl, 'plus');
      newPropertyButtonEl.createSpan({ text: 'Add property' });
    }

    function addKey(shouldFocusValue: boolean): void {
      keySuggest.close();
      const key = input.value.trim();
      // `Object.keys` rather than `hasOwn`: the latter is a type guard, and its false branch narrows
      // `$object` to something the spread below can no longer accept.
      if (key && !Object.keys($object).includes(key)) {
        if (shouldFocusValue) {
          setPendingFocusKey(key);
        }
        onValueChange({ ...$object, [key]: '' });
      } else {
        restoreButton();
      }
    }

    input.addEventListener('keydown', (ke) => {
      ke.stopPropagation();
      if (ke.key === 'Enter' || ke.key === 'Tab') {
        ke.preventDefault();
        try {
          input.remove();
        } catch {
          /*
          Already removed by blur
          */
        }
        addKey(ke.key === 'Tab');
        return;
      }
      if (ke.key !== 'Escape') {
        return;
      }

      ke.preventDefault();
      restoreButton();
      // Back on the button, as Escape in Obsidian's own new key input goes back to its row.
      newPropertyButtonEl.focus();
    });
    input.addEventListener('blur', () => {
      if (input.isConnected) {
        addKey(false);
      }
    });
  });
}

function setCollapsedState(propertyEl: HTMLElement, isCollapsed: boolean): void {
  propertyEl.toggleClass('is-collapsed', isCollapsed);
  propertyEl.setAttribute('aria-expanded', String(!isCollapsed));
}

function sizeTopLevelKeyInputs(metadataContainerEl: HTMLElement): void {
  // Size the native key input of every top-level property to its content so the full-key-display
  // toggle (`width: auto`) can expand it. Obsidian renders plain scalar properties itself, so unlike
  // the object/list keys and nested keys the plugin never set their `size` - without this they stay
  // truncated even when full key display is on. The `size` is inert while the toggle is off, because
  // Obsidian's default input width overrides it until the body class switches to `width: auto`.
  for (const input of metadataContainerEl.querySelectorAll(':scope .metadata-property-key-input')) {
    if (input.instanceOf(HTMLInputElement) && !input.closest('.nested-properties-container')) {
      input.size = Math.max(1, input.value.length);
    }
  }
}

function updateToggleButton(params: UpdateToggleButtonParams): void {
  const { metadataContainerEl, toggleButton } = params;
  const allCollapsibles = metadataContainerEl.querySelectorAll('.nested-properties-collapsible');
  const isAllCollapsed = allCollapsibles.length > 0 && [...allCollapsibles].every((el) => el.classList.contains('is-collapsed'));

  toggleButton.setAttribute('aria-label', isAllCollapsed ? 'Expand all nested properties' : 'Collapse all nested properties');
  toggleButton.empty();
  setIcon(toggleButton, isAllCollapsed ? 'chevrons-up-down' : 'chevrons-down-up');
}
