import * as React from 'react';

import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { subscribeToNothing } from '../utils/subscribeToNothing';

/**
 * Whether Chromium's sandbox contains Desktop's pages, once Desktop says it shows them in this window;
 * null until then, and where the window has none, as in a Session that does not carry pages.
 */
export function useWebPagesSandboxed(webPages: WorkbenchWebPages | undefined): boolean | null {
	const read = (): boolean | null => webPages?.getSnapshot().sandboxed ?? null;
	return React.useSyncExternalStore(webPages?.subscribe ?? subscribeToNothing, read, read);
}
