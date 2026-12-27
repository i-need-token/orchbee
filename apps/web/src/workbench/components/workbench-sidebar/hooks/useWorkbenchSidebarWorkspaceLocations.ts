import { sourceControlMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type {
	WorkbenchWorkspaceLocation,
	WorkbenchWorkspaceLocationSource,
} from '../../../types/workbench-workspace-location';
import {
	workbenchWorkspaceLocationLine,
	type WorkbenchWorkspaceLocationLine,
} from '../../../utils/workbench-workspace-location-line';

/** What a Workspace's row and its card show of where it stands. */
export interface WorkbenchSidebarWorkspaceLocation {
	/** Lines the uncommitted changes add; the card shows a positive count. */
	readonly added: number;
	/** The checked-out branch; null while there is none or Git has not answered. */
	readonly branch: string | null;
	/** The positive counts in words, for the row's accessible name. */
	readonly changesLabel: string | null;
	/** Commits to push and to pull, in the form the Git view's sync has; null while both are zero. */
	readonly divergenceLabel: string | null;
	/** The whole folder, with a local home folder shortened to `~`; null while unknown. */
	readonly folder: string | null;
	readonly heldName: string | null;
	/** The second line: the branch, otherwise the directory's own folder name, or `~` for home. */
	readonly line: WorkbenchWorkspaceLocationLine | null;
	/** Lines the uncommitted changes remove; the card shows a positive count. */
	readonly removed: number;
}

const NO_LOCATIONS: ReadonlyMap<string, WorkbenchWorkspaceLocation> = new Map();

/** Observes Workspace locations while the sidebar shows, and words them for its rows. */
export function useWorkbenchSidebarWorkspaceLocations(
	source: WorkbenchWorkspaceLocationSource | undefined,
): ReadonlyMap<string, WorkbenchSidebarWorkspaceLocation> {
	const intl = useOrchbeeIntl();
	// One subscription per source: a source observes only while subscribed, so resubscribing on every
	// render would restart its reads.
	const store = React.useMemo(
		() => ({
			getSnapshot: () => source?.getSnapshot() ?? NO_LOCATIONS,
			subscribe: (listener: () => void) => source?.subscribe(listener) ?? (() => undefined),
		}),
		[source],
	);
	const locations = React.useSyncExternalStore(
		store.subscribe,
		store.getSnapshot,
		store.getSnapshot,
	);
	return React.useMemo(() => {
		const rows = new Map<string, WorkbenchSidebarWorkspaceLocation>();
		for (const [workspaceId, location] of locations) {
			// Unknown counts read as none: nothing shows for them, never a zero.
			const added = location.git?.changes?.added ?? 0;
			const removed = location.git?.changes?.removed ?? 0;
			const counts = [
				[workbenchMessages.workspaceGitAdded, added],
				[workbenchMessages.workspaceGitRemoved, removed],
			] as const;
			const labels = counts.flatMap(([message, count]) =>
				count > 0 ? [intl.formatMessage(message, { count })] : [],
			);
			const { ahead, behind } = location.git?.divergence ?? { ahead: 0, behind: 0 };
			rows.set(workspaceId, {
				added,
				branch: location.git?.branch ?? null,
				changesLabel: labels.length === 0 ? null : labels.join('. '),
				divergenceLabel:
					ahead === 0 && behind === 0
						? null
						: intl.formatMessage(sourceControlMessages.syncBoth, { ahead, behind }),
				folder: location.folder,
				heldName: location.heldName,
				line: workbenchWorkspaceLocationLine(location),
				removed,
			});
		}
		return rows;
	}, [intl, locations]);
}
