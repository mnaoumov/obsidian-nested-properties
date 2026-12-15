import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';
import type { App } from 'obsidian';

import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import {
  afterEach,
  describe,
  expect,
  it
} from 'vitest';

import { NestedPropertyOccurrencesPatchComponent } from './nested-property-occurrences-patch-component.ts';

interface CacheStub {
  readonly frontmatter?: GenericObject;
}

interface MetadataTypeManagerStub {
  readonly getAllProperties: () => Record<string, object>;
  readonly getPropertyOccurrences?: () => Record<string, number>;
}

const caches: CacheStub[] = [
  { frontmatter: { book: { author: 'Ursula' }, title: 'Lathe' } },
  { frontmatter: { 'book': { author: 'Le Guin', year: 1971 }, 'book.year': 1 } },
  { frontmatter: { songs: [{ title: 'A' }, { title: 'B' }] } },
  {}
];

function createApp(metadataTypeManager: MetadataTypeManagerStub): App {
  return castTo<App>({
    metadataCache: {
      iterateFileCache(callback: (path: string, cache: CacheStub) => void): void {
        for (const [index, cache] of caches.entries()) {
          callback(`note-${String(index)}.md`, cache);
        }
      }
    },
    metadataTypeManager
  });
}

function createMetadataTypeManager(propertyNames: readonly string[]): Required<MetadataTypeManagerStub> {
  return {
    getAllProperties: (): Record<string, object> => Object.fromEntries(propertyNames.map((name) => [name, {}])),
    getPropertyOccurrences(): Record<string, number> {
      const occurrences: Record<string, number> = {};
      for (const { frontmatter } of caches) {
        for (const key of Object.keys(frontmatter ?? {})) {
          occurrences[key] = (occurrences[key] ?? 0) + 1;
        }
      }
      return occurrences;
    }
  };
}

describe('NestedPropertyOccurrencesPatchComponent', () => {
  let component: NestedPropertyOccurrencesPatchComponent | null = null;

  afterEach(() => {
    component?.unload();
    component = null;
  });

  function load(metadataTypeManager: MetadataTypeManagerStub): void {
    component = new NestedPropertyOccurrencesPatchComponent({ app: createApp(metadataTypeManager) });
    component.load();
  }

  it('should count the notes that carry each nested property', () => {
    const metadataTypeManager = createMetadataTypeManager(['book', 'book.author', 'book.year', 'songs.title', 'title']);
    load(metadataTypeManager);
    expect(metadataTypeManager.getPropertyOccurrences()).toEqual({
      'book': 2,
      'book.author': 2,
      // One note has a literal `book.year` key, which Obsidian counts; the other note's nested value is added.
      'book.year': 1,
      'songs': 1,
      'songs.title': 1,
      'title': 1
    });
  });

  it('should add the nested count to a literal dotted key counted by Obsidian', () => {
    caches.push({ frontmatter: { book: { year: 2000 } } });
    try {
      const metadataTypeManager = createMetadataTypeManager(['book.year']);
      load(metadataTypeManager);
      expect(metadataTypeManager.getPropertyOccurrences()['book.year']).toBe(2);
    } finally {
      caches.pop();
    }
  });

  it('should leave the counts alone when no nested property is listed', () => {
    const metadataTypeManager = createMetadataTypeManager(['book', 'title']);
    load(metadataTypeManager);
    expect(metadataTypeManager.getPropertyOccurrences()).toEqual({ 'book': 2, 'book.year': 1, 'songs': 1, 'title': 1 });
  });

  it('should leave a nested property that no note carries at 0', () => {
    const metadataTypeManager = createMetadataTypeManager(['book.publisher']);
    load(metadataTypeManager);
    expect(metadataTypeManager.getPropertyOccurrences()['book.publisher']).toBeUndefined();
  });

  it('should restore the original on unload', () => {
    const metadataTypeManager = createMetadataTypeManager(['book.author']);
    const original = metadataTypeManager.getPropertyOccurrences;
    load(metadataTypeManager);
    component?.unload();
    component = null;
    expect(metadataTypeManager.getPropertyOccurrences()['book.author']).toBeUndefined();
    expect(metadataTypeManager.getPropertyOccurrences).toBe(original);
  });

  it('should patch nothing when the method is missing', () => {
    const metadataTypeManager: MetadataTypeManagerStub = { getAllProperties: () => ({}) };
    load(metadataTypeManager);
    expect(metadataTypeManager.getPropertyOccurrences).toBeUndefined();
  });
});
