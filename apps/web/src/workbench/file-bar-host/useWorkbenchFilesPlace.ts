import * as React from 'react';

import type { FileOverlayPlace } from '../../file-overlay';
import type { FileSessionRegistry } from '../../file-session';

/**
 * Where a Workspace's own files are, as their session last told; null before it has, and without
 * sessions. A Workspace that shows again starts with what was told of it last.
 */
export function useWorkbenchFilesPlace(
	sessions: FileSessionRegistry | null,
	workspaceId: string | null,
): FileOverlayPlace | null {
	const [told, setTold] = React.useState<ReadonlyMap<string, FileOverlayPlace>>(() => new Map());
	React.useEffect(() => {
		if (sessions === null || workspaceId === null) return undefined;
		const hold = sessions.hold(workspaceId);
		const unfollow = hold.session.subscribe((event) => {
			// An update names the root only where it moved, appeared or went missing.
			if (event.kind === 'gap' || event.root === null) return;
			const root = event.root.state === 'none' ? null : event.root.path;
			const stated = event.kind === 'snapshot' ? event.rules : null;
			setTold((before) => {
				const known = before.get(workspaceId);
				const rules = stated ?? known?.rules;
				if (rules === undefined || (known?.root === root && known.rules === rules)) return before;
				return new Map(before).set(workspaceId, { root, rules });
			});
		});
		return () => {
			unfollow();
			hold.release();
		};
	}, [sessions, workspaceId]);
	return workspaceId === null ? null : (told.get(workspaceId) ?? null);
}
