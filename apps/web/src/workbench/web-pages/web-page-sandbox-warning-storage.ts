import { z } from 'zod';

import type { WorkbenchLayoutStorage } from '../../workbench-layout-storage';

/**
 * Whether the person dismissed the warning that Chromium's sandbox does not contain the pages, kept
 * for the install, whose Sessions' windows share it. The dismissal holds while the sandbox stays off;
 * once Desktop says it contains the pages again, the record ends it, so the warning shows again if
 * the sandbox is ever off again. Losing the record only shows the warning once more.
 */
const WEB_PAGE_SANDBOX_WARNING_STORAGE_KEY = 'orchbee:web-pages:sandbox-warning-dismissal:v1';

const StoredSandboxWarningDismissalSchema = z.strictObject({ dismissed: z.boolean() });

export function readWebPageSandboxWarningDismissed(
	storage: WorkbenchLayoutStorage | undefined,
): boolean {
	if (storage === undefined) return false;
	try {
		const serializedValue = storage.getItem(WEB_PAGE_SANDBOX_WARNING_STORAGE_KEY);
		if (serializedValue === null) return false;
		const result = StoredSandboxWarningDismissalSchema.safeParse(JSON.parse(serializedValue));
		return result.success && result.data.dismissed;
	} catch {
		return false;
	}
}

export function writeWebPageSandboxWarningDismissed(
	storage: WorkbenchLayoutStorage | undefined,
	dismissed: boolean,
): void {
	if (storage === undefined) return;
	try {
		storage.setItem(WEB_PAGE_SANDBOX_WARNING_STORAGE_KEY, JSON.stringify({ dismissed }));
	} catch {
		// Device-local persistence is best effort: a lost write only shows the warning once more.
	}
}
