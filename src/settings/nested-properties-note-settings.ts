import type { App } from 'obsidian';

import { getNoteSettings } from '@mnaoumov/obsidian-lib/note-settings';

interface GetInitialExpandLevelParams {
  readonly app: App;
  readonly fallbackLevel: number;
  readonly pluginName: string;
  readonly sourcePath: string;
}

/**
 * The per-note settings a note may carry under its `nestedProperties` frontmatter key.
 *
 * ```yaml
 * ---
 * nestedProperties:
 *   initialExpandLevel: 2
 * ---
 * ```
 *
 * The key and its members are camelCase, mirroring the `PluginSettings` field names one-to-one, which is the
 * convention the author's other plugins follow for a plugin-scoped frontmatter key.
 */
interface NestedPropertiesNoteSettings {
  readonly initialExpandLevel: number;
}

/**
 * The expand level in force for a note: its own `nestedProperties.initialExpandLevel` when that is a valid
 * level, and the plugin setting otherwise.
 *
 * Read synchronously from the metadata cache, because the property widget's render path is synchronous.
 */
export function getInitialExpandLevel(params: GetInitialExpandLevelParams): number {
  const { app, fallbackLevel, pluginName, sourcePath } = params;
  const noteSettings = getNoteSettings<NestedPropertiesNoteSettings>({
    app,
    pathOrFile: sourcePath,
    pluginName,
    typeGuards: { initialExpandLevel: isExpandLevel }
  });
  return noteSettings.initialExpandLevel ?? (isExpandLevel(fallbackLevel) ? fallbackLevel : 0);
}

/**
 * A level is a non-negative integer. Anything else - a string, a float, a negative number, a missing key -
 * is not an override at all and falls through to the next source.
 */
function isExpandLevel(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
