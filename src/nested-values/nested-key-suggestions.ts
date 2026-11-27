// Cspell:ignore Heitmann -- The copyright holder's name, kept verbatim as the MIT license requires.
/*
The counting and ranking below are adapted from `YAML Editor` (https://github.com/idheitmann/obsidian-yaml-editor,
`src/yaml/schema.ts`, `SchemaTracker.keysAt`, at commit 1e2931f), which is under this license:

MIT License

Copyright (c) 2026 Ivan Heitmann

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';

/**
 * How often each key appears at each parent path, across a set of notes. Built by {@link countNestedKeys}.
 */
export type NestedKeyCounts = ReadonlyMap<string, ReadonlyMap<string, number>>;

/**
 * One step of a key path: an object key, or the index of a list item.
 */
export type NestedKeyPathSegment = number | string;

/**
 * A key suggested for a nested object, with how often notes use it at the same path.
 */
export interface NestedKeySuggestion {
  /**
   * How many times the key appears at the same path across the counted notes.
   */
  readonly count: number;

  /**
   * The key, spelled as the notes spell it.
   */
  readonly key: string;
}

/**
 * Parameters for {@link getNestedKeySuggestions}.
 */
interface GetNestedKeySuggestionsParams {
  /**
   * The counts built by {@link countNestedKeys}.
   */
  readonly counts: NestedKeyCounts;

  /**
   * The keys the object being edited already has. They are never suggested.
   */
  readonly existingKeys: readonly string[];

  /**
   * The path of the object being edited, from its top-level property down (for example `['book']`, or
   * `['authors', 0]` for an object that is a list item).
   */
  readonly parentKeyPath: readonly NestedKeyPathSegment[];

  /**
   * The text typed so far. Matched case-insensitively anywhere in the key; empty matches every key.
   */
  readonly query: string;
}

interface RankedNestedKeySuggestion extends NestedKeySuggestion {
  readonly isPrefixMatch: boolean;
}

/**
 * Counts, for every object nested inside the given frontmatter objects, how often each of its keys appears at its path.
 *
 * As in `YAML Editor`, every list item counts as the same path, so the keys of one item of `authors` are
 * suggested for another. The top-level keys themselves are not counted: Obsidian's own key input suggests those.
 * Each occurrence counts, so a key that every item of a list uses ranks above one that a single item uses.
 *
 * @param frontmatterObjects - The frontmatter of every note to learn from.
 * @returns The counts, to pass to {@link getNestedKeySuggestions}.
 */
export function countNestedKeys(frontmatterObjects: Iterable<GenericObject>): NestedKeyCounts {
  const counts = new Map<string, Map<string, number>>();
  for (const frontmatter of frontmatterObjects) {
    for (const [key, value] of Object.entries(frontmatter)) {
      countInto(value, [key], counts);
    }
  }
  return counts;
}

/**
 * Suggests the keys that other notes use at the same path as the object being edited, most used first.
 *
 * Keys starting with the query rank above keys that merely contain it; within each group the more used key comes
 * first, then the alphabetically earlier one. The parent path matches case-insensitively, as Obsidian matches
 * property names.
 *
 * @param params - The parameters.
 * @returns The suggestions.
 */
export function getNestedKeySuggestions(params: GetNestedKeySuggestionsParams): NestedKeySuggestion[] {
  const { counts, existingKeys, parentKeyPath, query } = params;
  const keyCounts = counts.get(toPathId(parentKeyPath));
  if (!keyCounts) {
    return [];
  }

  const existing = new Set(existingKeys.map((key) => key.toLowerCase()));
  const lowerQuery = query.trim().toLowerCase();
  const suggestions: RankedNestedKeySuggestion[] = [];
  for (const [key, count] of keyCounts) {
    const lowerKey = key.toLowerCase();
    if (existing.has(lowerKey) || !lowerKey.includes(lowerQuery)) {
      continue;
    }
    suggestions.push({ count, isPrefixMatch: lowerKey.startsWith(lowerQuery), key });
  }

  suggestions.sort((a, b) => Number(b.isPrefixMatch) - Number(a.isPrefixMatch) || b.count - a.count || a.key.localeCompare(b.key));
  return suggestions.map(({ count, key }) => ({ count, key }));
}

function countInto(value: unknown, keyPath: NestedKeyPathSegment[], counts: Map<string, Map<string, number>>): void {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      countInto(item, [...keyPath, index], counts);
    }
    return;
  }

  if (value === null || typeof value !== 'object') {
    return;
  }

  const pathId = toPathId(keyPath);
  let keyCounts = counts.get(pathId);
  if (!keyCounts) {
    keyCounts = new Map<string, number>();
    counts.set(pathId, keyCounts);
  }
  for (const [key, child] of Object.entries(value as GenericObject)) {
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
    countInto(child, [...keyPath, key], counts);
  }
}

// A key may itself hold a dot, so the path is kept as a list rather than joined. Every list index is the same
// step, and keys compare case-insensitively.
function toPathId(keyPath: readonly NestedKeyPathSegment[]): string {
  return JSON.stringify(keyPath.map((segment) => typeof segment === 'number' ? null : segment.toLowerCase()));
}
