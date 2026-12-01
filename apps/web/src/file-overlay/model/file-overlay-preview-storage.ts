import { z } from 'zod';

const FILE_OVERLAY_PREVIEW_STORAGE_KEY = 'orchbee:file-overlay:preview-tabs:v1';
const StoredFileOverlayPreviewSchema = z.strictObject({ enabled: z.boolean() });

type FileOverlayPreviewStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Whether files can open in preview on this device, the same for every Workspace; that they can,
 * VS Code's default, when there is no record it can trust.
 */
export function readFileOverlayPreviews(storage: FileOverlayPreviewStorage | undefined): boolean {
	if (storage === undefined) return true;

	try {
		const serializedValue = storage.getItem(FILE_OVERLAY_PREVIEW_STORAGE_KEY);
		if (serializedValue === null) return true;
		const result = StoredFileOverlayPreviewSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.enabled : true;
	} catch {
		return true;
	}
}

/** Keeps whether files can open in preview. */
export function writeFileOverlayPreviews(
	storage: FileOverlayPreviewStorage | undefined,
	enabled: boolean,
): void {
	if (storage === undefined) return;

	try {
		storage.setItem(FILE_OVERLAY_PREVIEW_STORAGE_KEY, JSON.stringify({ enabled }));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
