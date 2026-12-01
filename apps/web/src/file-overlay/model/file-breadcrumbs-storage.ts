import { z } from 'zod';

const FILE_BREADCRUMBS_STORAGE_KEY = 'orchbee:file-overlay:breadcrumbs:v1';
const StoredFileBreadcrumbsSchema = z.strictObject({ enabled: z.boolean() });

type FileBreadcrumbsStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Whether breadcrumbs show on this device, the same for every Workspace; that they do, VS Code's
 * default, when there is no record it can trust.
 */
export function readFileBreadcrumbs(storage: FileBreadcrumbsStorage | undefined): boolean {
	if (storage === undefined) return true;

	try {
		const serializedValue = storage.getItem(FILE_BREADCRUMBS_STORAGE_KEY);
		if (serializedValue === null) return true;
		const result = StoredFileBreadcrumbsSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.enabled : true;
	} catch {
		return true;
	}
}

/** Keeps whether breadcrumbs show. */
export function writeFileBreadcrumbs(
	storage: FileBreadcrumbsStorage | undefined,
	enabled: boolean,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(FILE_BREADCRUMBS_STORAGE_KEY, JSON.stringify({ enabled }));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
