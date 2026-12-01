import { useMemo } from 'react';

import { OpenEditorsList } from '../model/OpenEditorsList';
import type { OpenEditorsHost } from '../types/open-editors-host';

/** The list of a Workspace's tabs, which follows them while it shows; null outside a Workspace. */
export function useOpenEditorsList(host: OpenEditorsHost | null): OpenEditorsList | null {
	const state = host?.state ?? null;
	return useMemo(() => (state === null ? null : new OpenEditorsList(state)), [state]);
}
