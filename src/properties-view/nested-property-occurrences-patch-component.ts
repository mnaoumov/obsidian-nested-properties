import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';
import type { App } from 'obsidian';

import { MonkeyAroundComponent } from '@mnaoumov/obsidian-lib/components/monkey-around-component';

import { hasNestedPropertyOccurrence } from '../nested-values/nested-property-paths.ts';

/**
 * Parameters for constructing a {@link NestedPropertyOccurrencesPatchComponent}.
 */
interface NestedPropertyOccurrencesPatchComponentConstructorParams {
  readonly app: App;
}

/**
 * Counts nested properties in Obsidian's property counts, so the All properties view shows how many notes use
 * each one and sorts them by frequency correctly (issue #20).
 *
 * The All properties view lists `metadataTypeManager.getAllProperties()`, which includes every key assigned a
 * type in `types.json`. A nested property whose type was set in the Properties editor is stored there under its
 * dotted path (`book.author`), so it is listed. Its count comes from `metadataTypeManager.getPropertyOccurrences()`,
 * which only counts top-level frontmatter keys, so every nested property read 0 and sorted last. The same counts
 * feed the `properties` command of the Obsidian CLI.
 *
 * The patch calls the original first and then adds, for every dotted key Obsidian lists, the number of notes that
 * carry it (see {@link hasNestedPropertyOccurrence}). Nothing is patched if the method is missing.
 */
export class NestedPropertyOccurrencesPatchComponent extends MonkeyAroundComponent {
  private readonly app: App;

  public constructor(params: NestedPropertyOccurrencesPatchComponentConstructorParams) {
    super();
    this.app = params.app;
  }

  public override onload(): void {
    const { metadataTypeManager } = this.app;
    if (typeof Reflect.get(metadataTypeManager, 'getPropertyOccurrences') !== 'function') {
      return;
    }

    this.registerMethodPatch({
      $object: metadataTypeManager,
      methodName: 'getPropertyOccurrences',
      patchHandler: ({ fallback }) => this.addNestedOccurrences(fallback())
    });
  }

  private addNestedOccurrences(occurrences: Record<string, number>): Record<string, number> {
    const nestedKeys = Object.keys(this.app.metadataTypeManager.getAllProperties()).filter((key) => key.includes('.'));
    if (nestedKeys.length === 0) {
      return occurrences;
    }

    this.app.metadataCache.iterateFileCache((_path, cache) => {
      const frontmatter = cache.frontmatter as GenericObject | undefined;
      if (!frontmatter) {
        return;
      }
      for (const key of nestedKeys) {
        if (hasNestedPropertyOccurrence(frontmatter, key)) {
          occurrences[key] = (occurrences[key] ?? 0) + 1;
        }
      }
    });
    return occurrences;
  }
}
