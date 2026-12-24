import type { BulkOperationCommitComponent } from '@mnaoumov/obsidian-lib/components/bulk-operation-commit-component';
import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { ResourceLockComponent } from '@mnaoumov/obsidian-lib/resource-lock';
import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';
import type {
  App,
  TFile
} from 'obsidian';

import { reportBulkOperationProgress } from '@mnaoumov/obsidian-lib/bulk-operation-progress';
import { MonkeyAroundComponent } from '@mnaoumov/obsidian-lib/components/monkey-around-component';
import { processFrontmatter } from '@mnaoumov/obsidian-lib/file-manager';

import {
  didDeleteNestedPropertyOccurrences,
  hasNestedPropertyOccurrence,
  renameNestedPropertyOccurrences
} from '../nested-values/nested-property-paths.ts';

/**
 * Parameters for constructing a {@link NestedPropertyAllPropertiesActionsPatchComponent}.
 */
interface NestedPropertyAllPropertiesActionsPatchComponentConstructorParams {
  readonly app: App;

  /**
   * Wraps the writes in `chore: before OP<n>` / `OP<n>: <summary>` git commits when the plugin's
   * `shouldCommitBulkOperations` setting is on, as the plugin's own vault-wide commands do.
   */
  readonly bulkOperationCommitComponent: Pick<BulkOperationCommitComponent, 'runBulkOperation'>;
  readonly pluginNoticeComponent: PluginNoticeComponent;
  readonly resourceLockComponent: null | ResourceLockComponent;
}

interface RenamePlan {
  readonly conflictCount: number;
  readonly files: TFile[];
  readonly unsupportedCount: number;
}

/**
 * Makes the Rename and Delete actions of Obsidian's core All properties view work on nested properties.
 *
 * The view lists every key that has a type in `types.json`, so a nested property whose type was set in the
 * Properties editor is listed under its dotted path (`book.author`). Its Rename and Delete call
 * `app.fileManager.renameProperty(oldKey, newKey)` and `app.fileManager.deleteProperty(key)` (read from `app.js`
 * 1.16.1), which only rewrite notes that carry the key at the TOP level, so for a nested property they moved or
 * dropped the type and changed no note, with no error.
 *
 * Both methods are patched: the original still runs (it moves the key's own type and handles a note whose top-level
 * key is spelled as the whole dotted path), and the patch also rewrites every note where the dotted path resolves
 * into nested objects or into the items of a list. The types of the key's descendants (`book.author.first`) follow
 * it, for a top-level key too, since its nested types would otherwise point at nothing. A rename that has no
 * unambiguous result in some note (a key of list items moved to another parent) writes nothing and throws, which
 * makes the view put the old name back. Nothing is patched if a method is missing.
 */
export class NestedPropertyAllPropertiesActionsPatchComponent extends MonkeyAroundComponent {
  private readonly app: App;
  private readonly bulkOperationCommitComponent: Pick<BulkOperationCommitComponent, 'runBulkOperation'>;
  private readonly pluginNoticeComponent: PluginNoticeComponent;
  private readonly resourceLockComponent: null | ResourceLockComponent;

  public constructor(params: NestedPropertyAllPropertiesActionsPatchComponentConstructorParams) {
    super();
    this.app = params.app;
    this.bulkOperationCommitComponent = params.bulkOperationCommitComponent;
    this.pluginNoticeComponent = params.pluginNoticeComponent;
    this.resourceLockComponent = params.resourceLockComponent;
  }

  public override onload(): void {
    const { fileManager } = this.app;
    if (typeof Reflect.get(fileManager, 'renameProperty') === 'function') {
      this.registerMethodPatch({
        $object: fileManager,
        methodName: 'renameProperty',
        patchHandler: ({
          fallback,
          originalArguments: [oldKey, newKey]
        }) => this.renameProperty(oldKey, newKey, fallback)
      });
    }
    if (typeof Reflect.get(fileManager, 'deleteProperty') === 'function') {
      this.registerMethodPatch({
        $object: fileManager,
        methodName: 'deleteProperty',
        patchHandler: ({
          fallback,
          originalArguments: [key]
        }) => this.deleteProperty(key, fallback)
      });
    }
  }

  private async deleteProperty(path: string, fallback: () => Promise<void>): Promise<void> {
    const files = this.findFiles((frontmatter) => hasNestedPropertyOccurrence(frontmatter, path));
    if (files.length === 0) {
      await fallback();
    } else {
      await this.bulkOperationCommitComponent.runBulkOperation({
        operation: async () => {
          await fallback();
          for (const file of files) {
            await this.writeFrontmatter(file, (frontmatter) => {
              didDeleteNestedPropertyOccurrences(frontmatter, path);
            });
            reportBulkOperationProgress();
          }
          return files.length;
        },
        summary: `Delete property ${path} from all notes`
      });
    }
    await this.unsetDescendantTypes(path);
  }

  private findFiles(isMatch: (frontmatter: GenericObject) => boolean): TFile[] {
    return this.app.vault.getMarkdownFiles().filter((file) => {
      const frontmatter = this.getFrontmatter(file);
      return frontmatter !== null && isMatch(frontmatter);
    });
  }

  private getFrontmatter(file: TFile): GenericObject | null {
    return (this.app.metadataCache.getFileCache(file)?.frontmatter as GenericObject | undefined) ?? null;
  }

  private getTypedDescendants(path: string): string[] {
    const prefix = `${path.toLowerCase()}.`;
    return Object.keys(this.app.metadataTypeManager.assignedWidgets).filter((key) => key.toLowerCase().startsWith(prefix));
  }

  private async moveDescendantTypes(fromPath: string, toPath: string): Promise<void> {
    const { metadataTypeManager } = this.app;
    for (const key of this.getTypedDescendants(fromPath)) {
      const widget = metadataTypeManager.assignedWidgets[key]?.widget;
      await metadataTypeManager.unsetType(key);
      const newKey = `${toPath}${key.slice(fromPath.length)}`;
      if (widget && metadataTypeManager.getAssignedWidget(newKey) === null) {
        await metadataTypeManager.setUserType(newKey, widget);
      }
    }
  }

  private planRename(fromPath: string, toPath: string): RenamePlan {
    let conflictCount = 0;
    let unsupportedCount = 0;
    const files = this.findFiles((frontmatter) => {
      // eslint-disable-next-line n/no-unsupported-features/node-builtins -- structuredClone is a Web/Electron API available in Obsidian's renderer; the rule wrongly flags it against the Node engines range.
      const result = renameNestedPropertyOccurrences({ fromPath, frontmatter: structuredClone(frontmatter), toPath });
      if (result === 'conflict') {
        conflictCount++;
      } else if (result === 'unsupported') {
        unsupportedCount++;
      }
      return result === 'renamed';
    });
    return { conflictCount, files, unsupportedCount };
  }

  private async renameProperty(fromPath: string, toPath: string, fallback: () => Promise<void>): Promise<void> {
    const plan = this.planRename(fromPath, toPath);
    if (plan.unsupportedCount > 0) {
      const message = `Cannot rename "${fromPath}" to "${toPath}": in ${describeNoteCount(plan.unsupportedCount)} it is a key of list items, `
        + 'which can only be renamed to another key of the same items. Nothing was changed.';
      this.pluginNoticeComponent.showNotice(message);
      throw new Error(message);
    }

    if (plan.files.length === 0) {
      await fallback();
    } else {
      await this.bulkOperationCommitComponent.runBulkOperation({
        operation: async () => {
          await fallback();
          for (const file of plan.files) {
            await this.writeFrontmatter(file, (frontmatter) => {
              renameNestedPropertyOccurrences({ fromPath, frontmatter, toPath });
            });
            reportBulkOperationProgress();
          }
          return plan.files.length;
        },
        summary: `Rename property ${fromPath} to ${toPath} in all notes`
      });
    }
    await this.moveDescendantTypes(fromPath, toPath);

    if (plan.conflictCount > 0) {
      this.pluginNoticeComponent.showNotice(
        `"${fromPath}" was not renamed in ${describeNoteCount(plan.conflictCount)} that already ${plan.conflictCount === 1 ? 'has' : 'have'} "${toPath}".`
      );
    }
  }

  private async unsetDescendantTypes(path: string): Promise<void> {
    for (const key of this.getTypedDescendants(path)) {
      await this.app.metadataTypeManager.unsetType(key);
    }
  }

  private async writeFrontmatter(file: TFile, frontmatterFunction: (frontmatter: GenericObject) => void): Promise<void> {
    await processFrontmatter({
      app: this.app,
      frontmatterFunction: (frontmatter) => {
        frontmatterFunction(frontmatter);
      },
      pathOrFile: file,
      pluginNoticeComponent: this.pluginNoticeComponent,
      resourceLockComponent: this.resourceLockComponent
    });
  }
}

function describeNoteCount(count: number): string {
  return `${String(count)} ${count === 1 ? 'note' : 'notes'}`;
}
