import type { BulkOperationCommitComponent } from '@mnaoumov/obsidian-lib/components/bulk-operation-commit-component';
import type { PluginNoticeComponent } from '@mnaoumov/obsidian-lib/components/plugin-notice-component';
import type { GenericObject } from '@mnaoumov/typescript-lib/type-guards';
import type { App as AppOriginal } from 'obsidian';
import type { MockInstance } from 'vitest';

import { noopAsync } from '@mnaoumov/typescript-lib/function';
import { castTo } from '@mnaoumov/typescript-lib/object-utils';
import dedent from 'dedent';
import { App } from 'obsidian-test-mocks/obsidian';
import {
  afterEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { NestedPropertyAllPropertiesActionsPatchComponent } from './nested-property-all-properties-actions-patch-component.ts';

interface FileManagerStub {
  readonly deleteProperty?: (key: string) => Promise<void>;
  readonly renameProperty?: (oldKey: string, newKey: string) => Promise<void>;
}

type RunBulkOperationSpy = MockInstance<BulkOperationCommitComponent['runBulkOperation']>;

interface TestContext {
  readonly app: AppOriginal;
  readonly component: NestedPropertyAllPropertiesActionsPatchComponent;
  readonly fileManager: FileManagerStub;
  readonly originalDelete: ReturnType<typeof vi.fn>;
  readonly originalRename: ReturnType<typeof vi.fn>;
  readonly runBulkOperation: RunBulkOperationSpy;
  readonly showNotice: ReturnType<typeof vi.fn>;
  readonly types: Record<string, TypeEntry>;
}

interface TypeEntry {
  readonly name: string;
  readonly widget: string;
}

const BOOK_A = dedent`
  ---
  book:
    author: Ursula
    year: 1969
  ---\n
`;

const BOOK_B = dedent`
  ---
  book:
    author: Herbert
    writer: Frank
  ---\n
`;

const SONGS = dedent`
  ---
  songs:
    - title: A
    - title: B
  ---\n
`;

let context: null | TestContext = null;

function frontmatterOf(app: AppOriginal, path: string): GenericObject {
  const file = app.vault.getFileByPath(path);
  if (!file) {
    throw new Error(`Missing file ${path}`);
  }
  return (app.metadataCache.getFileCache(file)?.frontmatter ?? {}) as GenericObject;
}

function load(files: Record<string, string>, shouldDefineMethods = true): TestContext {
  const app = App.createConfigured__({ files }).asOriginalType__();
  const types: Record<string, TypeEntry> = {
    'book.author': { name: 'book.author', widget: 'text' },
    'book.author.first': { name: 'book.author.first', widget: 'text' },
    'book.year': { name: 'book.year', widget: 'number' }
  };
  Object.defineProperty(app, 'metadataTypeManager', {
    value: {
      assignedWidgets: types,
      getAssignedWidget: (key: string): null | string => Object.entries(types).find(([typeKey]) => typeKey === key)?.[1].widget ?? null,
      setUserType: vi.fn((key: string, widget: string): Promise<void> => {
        types[key] = { name: key, widget };
        return noopAsync();
      }),
      unsetType: vi.fn((key: string): Promise<void> => {
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- Mirrors `types.json` dropping a key.
        delete types[key];
        return noopAsync();
      })
    }
  });
  const originalRename = vi.fn((): Promise<void> => noopAsync());
  const originalDelete = vi.fn((): Promise<void> => noopAsync());
  // The mock throws on reading a member nobody assigned, so a missing method is assigned as undefined.
  Object.assign(app.fileManager, {
    deleteProperty: shouldDefineMethods ? originalDelete : undefined,
    renameProperty: shouldDefineMethods ? originalRename : undefined
  });
  const fileManager = castTo<FileManagerStub>(app.fileManager);
  const showNotice = vi.fn();
  const runBulkOperation: RunBulkOperationSpy = vi.fn(async (params) => params.operation());
  const component = new NestedPropertyAllPropertiesActionsPatchComponent({
    app,
    bulkOperationCommitComponent: castTo<BulkOperationCommitComponent>({ runBulkOperation }),
    pluginNoticeComponent: castTo<PluginNoticeComponent>({ showNotice }),
    resourceLockComponent: null
  });
  component.load();
  context = { app, component, fileManager, originalDelete, originalRename, runBulkOperation, showNotice, types };
  return context;
}

describe('NestedPropertyAllPropertiesActionsPatchComponent', () => {
  afterEach(() => {
    context?.component.unload();
    context = null;
  });

  describe('renameProperty', () => {
    it('renames the nested key in every note, runs the original and moves the descendant types', async () => {
      const { app, fileManager, originalRename, runBulkOperation, showNotice, types } = load({ 'a.md': BOOK_A, 'c.md': SONGS });

      await fileManager.renameProperty?.('book.author', 'book.name');

      expect(originalRename).toHaveBeenCalledWith('book.author', 'book.name');
      expect(frontmatterOf(app, 'a.md')).toEqual({ book: { name: 'Ursula', year: 1969 } });
      expect(frontmatterOf(app, 'c.md')).toEqual({ songs: [{ title: 'A' }, { title: 'B' }] });
      expect(runBulkOperation).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Rename property book.author to book.name in all notes' }));
      expect(Object.keys(types)).toEqual(expect.arrayContaining(['book.name.first']));
      expect(types['book.author.first']).toBeUndefined();
      expect(showNotice).not.toHaveBeenCalled();
    });

    it('renames a key of list items in every item', async () => {
      const { app, fileManager } = load({ 'c.md': SONGS });

      await fileManager.renameProperty?.('songs.title', 'songs.name');

      expect(frontmatterOf(app, 'c.md')).toEqual({ songs: [{ name: 'A' }, { name: 'B' }] });
    });

    it('skips a note that already has the target and says so', async () => {
      const { app, fileManager, showNotice } = load({ 'a.md': BOOK_A, 'b.md': BOOK_B, 'plain.md': 'No frontmatter.\n' });

      await fileManager.renameProperty?.('book.author', 'book.writer');

      expect(frontmatterOf(app, 'a.md')).toEqual({ book: { writer: 'Ursula', year: 1969 } });
      expect(frontmatterOf(app, 'b.md')).toEqual({ book: { author: 'Herbert', writer: 'Frank' } });
      expect(showNotice).toHaveBeenCalledWith('"book.author" was not renamed in 1 note that already has "book.writer".');
    });

    it('counts the skipped notes in the plural', async () => {
      const { fileManager, showNotice } = load({ 'b.md': BOOK_B, 'b2.md': BOOK_B });

      await fileManager.renameProperty?.('book.author', 'book.writer');

      expect(showNotice).toHaveBeenCalledWith('"book.author" was not renamed in 2 notes that already have "book.writer".');
    });

    it('writes nothing and throws when a key of list items would move to another parent', async () => {
      const { app, fileManager, originalRename, showNotice } = load({ 'c.md': SONGS });

      await expect(fileManager.renameProperty?.('songs.title', 'albums.title')).rejects.toThrow('Nothing was changed.');

      expect(originalRename).not.toHaveBeenCalled();
      expect(frontmatterOf(app, 'c.md')).toEqual({ songs: [{ title: 'A' }, { title: 'B' }] });
      expect(showNotice).toHaveBeenCalledWith(expect.stringContaining('in 1 note it is a key of list items'));
    });

    it('leaves a top-level rename to the original, moving only the nested types under it', async () => {
      const { fileManager, originalRename, runBulkOperation, types } = load({ 'a.md': BOOK_A });

      await fileManager.renameProperty?.('book', 'novel');

      expect(originalRename).toHaveBeenCalledWith('book', 'novel');
      expect(runBulkOperation).not.toHaveBeenCalled();
      expect(types).toEqual({
        'novel.author': { name: 'novel.author', widget: 'text' },
        'novel.author.first': { name: 'novel.author.first', widget: 'text' },
        'novel.year': { name: 'novel.year', widget: 'number' }
      });
    });

    it('keeps a type already assigned to the new descendant key', async () => {
      const { fileManager, types } = load({ 'a.md': BOOK_A });
      types['novel.year'] = { name: 'novel.year', widget: 'text' };

      await fileManager.renameProperty?.('book', 'novel');

      expect(types['novel.year']).toEqual({ name: 'novel.year', widget: 'text' });
    });
  });

  describe('deleteProperty', () => {
    it('deletes the nested key from every note, runs the original and unsets the descendant types', async () => {
      const { app, fileManager, originalDelete, runBulkOperation, types } = load({ 'a.md': BOOK_A, 'b.md': BOOK_B });

      await fileManager.deleteProperty?.('book.author');

      expect(originalDelete).toHaveBeenCalledWith('book.author');
      expect(frontmatterOf(app, 'a.md')).toEqual({ book: { year: 1969 } });
      expect(frontmatterOf(app, 'b.md')).toEqual({ book: { writer: 'Frank' } });
      expect(runBulkOperation).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Delete property book.author from all notes' }));
      expect(types['book.author.first']).toBeUndefined();
    });

    it('leaves a top-level delete to the original, unsetting only the nested types under it', async () => {
      const { fileManager, originalDelete, runBulkOperation, types } = load({ 'a.md': BOOK_A });

      await fileManager.deleteProperty?.('book');

      expect(originalDelete).toHaveBeenCalledWith('book');
      expect(runBulkOperation).not.toHaveBeenCalled();
      expect(types).toEqual({});
    });
  });

  it('should restore the originals on unload', () => {
    const { component, fileManager, originalDelete, originalRename } = load({});
    component.unload();
    context = null;
    expect(fileManager.renameProperty).toBe(originalRename);
    expect(fileManager.deleteProperty).toBe(originalDelete);
  });

  it('should patch nothing when the methods are missing', () => {
    const { fileManager } = load({}, false);
    expect(fileManager.renameProperty).toBeUndefined();
    expect(fileManager.deleteProperty).toBeUndefined();
  });
});
