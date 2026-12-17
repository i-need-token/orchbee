import { z } from 'zod';

import { FILE_VIEW_KINDS, type FileViewKind } from '../file-previews';

/**
 * The kinds of files that open as their code rather than their preview, as a person last switched one
 * of each on this device, the same for every Workspace. Every other kind opens as its preview.
 */
const FILE_VIEWS_STORAGE_KEY = 'orchbee:file-overlay:file-views:v1';
const StoredFileViewsSchema = z.strictObject({
	code: z.array(z.enum(FILE_VIEW_KINDS)).max(FILE_VIEW_KINDS.length),
});

type FileViewsStorage = Pick<Storage, 'getItem' | 'setItem'>;

const NONE: ReadonlySet<FileViewKind> = new Set();

/** The kinds that open as their code; none when there is no record it can trust. */
export function readFileViews(storage: FileViewsStorage | undefined): ReadonlySet<FileViewKind> {
	if (storage === undefined) return NONE;

	try {
		const serializedValue = storage.getItem(FILE_VIEWS_STORAGE_KEY);
		if (serializedValue === null) return NONE;
		const result = StoredFileViewsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? new Set(result.data.code) : NONE;
	} catch {
		return NONE;
	}
}

/** Keeps the kinds that open as their code. */
export function writeFileViews(
	storage: FileViewsStorage | undefined,
	code: ReadonlySet<FileViewKind>,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(FILE_VIEWS_STORAGE_KEY, JSON.stringify({ code: [...code] }));
	} catch {
		// What this device remembers of the interface is best effort and must not block it.
	}
}
