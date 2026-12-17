import * as React from 'react';

import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { subscribeToNothing } from '../utils/subscribeToNothing';

/**
 * Whether Chromium's sandbox contains Desktop's pages, once Desktop says it shows them in this window;
 * null until then, and where it shows none: a Session that does not carry pages closes the port
 * without a word.
 */
export function useWebPagesSandboxed(webPages: WorkbenchWebPages | undefined): boolean | null {
	const read = (): boolean | null => webPages?.getSnapshot().sandboxed ?? null;
	return React.useSyncExternalStore(webPages?.subscribe ?? subscribeToNothing, read, read);
}
