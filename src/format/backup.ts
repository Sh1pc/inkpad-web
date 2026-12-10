/** Whole-library backup `.inkpad`: zip with library.json, pages/<id>.inkp, assets/<name>. */
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { parseLibrary } from '../model/library';
import { newId } from '../model/ids';
import type { LibraryIndex, Page } from '../model/types';
import { decodePage, encodePage } from './pageCodec';

export function buildBackup(library: LibraryIndex, files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const zip: Zippable = { 'library.json': strToU8(JSON.stringify(library)) };
  for (const [path, bytes] of files) {
    if (path.startsWith('pages/') || path.startsWith('assets/')) zip[path] = [bytes, { level: 0 }];
  }
  return zipSync(zip);
}

export interface ImportBundle {
  readonly library: LibraryIndex;
  /** path → bytes, ready to be written to the store */
  readonly files: ReadonlyMap<string, Uint8Array>;
}

/** Reads a backup as copies with new ids, so importing never overwrites anything. */
export function readBackup(bytes: Uint8Array): ImportBundle {
  const entries = unzipSync(bytes);
  const index = entries['library.json'];
  if (!index) throw new Error('В файле нет library.json');
  const lib = parseLibrary(strFromU8(index));
  const files = new Map<string, Uint8Array>();
  const folderIds = new Map(lib.folders.map((f) => [f.id, newId()]));
  const assetNames = new Map<string, string>();

  const asset = (name: string | null): string | null => {
    if (name === null) return null;
    let renamed = assetNames.get(name);
    if (!renamed) {
      const dot = name.lastIndexOf('.');
      renamed = newId() + (dot >= 0 ? name.slice(dot) : '');
      assetNames.set(name, renamed);
      const data = entries[`assets/${name}`];
      if (data) files.set(`assets/${renamed}`, data);
    }
    return renamed;
  };

  const notebooks = lib.notebooks.map((nb) => {
    const pageIds = new Map<string, string>();
    for (const pid of nb.pageIds) {
      const data = entries[`pages/${pid}.inkp`];
      if (!data) continue;
      const page = decodePage(data);
      const id = newId();
      pageIds.set(pid, id);
      const bg = page.background;
      const copy: Page = {
        ...page,
        id,
        background: bg && { ...bg, pdfFile: asset(bg.pdfFile), imageFile: asset(bg.imageFile) },
      };
      files.set(`pages/${id}.inkp`, encodePage(copy));
    }
    if (pageIds.size === 0) throw new Error(`Конспект «${nb.title}» повреждён`);
    const mapped = (old: string) => pageIds.get(old);
    return {
      ...nb,
      id: newId(),
      folderId: (nb.folderId && folderIds.get(nb.folderId)) || null,
      pageIds: nb.pageIds.map(mapped).filter((x): x is string => !!x),
      pageTitles: Object.fromEntries(
        Object.entries(nb.pageTitles).flatMap(([k, v]) => (mapped(k) ? [[mapped(k)!, v]] : [])),
      ),
      recordings: nb.recordings.map((r) => ({ ...r, file: asset(r.file)! })),
      sidePdf: asset(nb.sidePdf),
      pdfLinks: nb.pdfLinks.map((l) => ({ ...l, pageId: mapped(l.pageId) ?? l.pageId })),
    };
  });

  const folders = lib.folders.map((f) => ({
    ...f,
    id: folderIds.get(f.id)!,
    parentId: (f.parentId && folderIds.get(f.parentId)) || null,
  }));
  return { library: { ...lib, notebooks, folders }, files };
}
