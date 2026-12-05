import type { ActionRuntime } from '@orchbee/actions';
import type { IntlShape } from '@orchbee/i18n';
import * as React from 'react';

import type { ProjectWorkspaceState } from '../../../../project-workspace';
import type { WorkbenchWorkspaceAgentOverviewView } from '../../../types/workbench-agent-overview';
import type { WorkbenchOtherMachines } from '../../../types/workbench-other-machines';
import type {
	WorkbenchWorkspaceLocation,
	WorkbenchWorkspaceLocationSource,
} from '../../../types/workbench-workspace-location';
import { subscribeToNothing } from '../../../utils/subscribeToNothing';
import { projectWorkbenchSearchPlaces } from '../model/project-workbench-search-places';
import type {
	WorkbenchSearchPlaceActions,
	WorkbenchSearchResult,
} from '../model/workbench-search-result';

/** What the window holds of its Agents and Workspaces, which Search lists while it is open. */
export interface WorkbenchSearchPlacesSource {
	/** Each Workspace's Agents, as the sidebar's overview holds them. */
	readonly agentOverviews: readonly WorkbenchWorkspaceAgentOverviewView[];
	/** Where each Workspace stands, read while Search is open as while the sidebar shows. */
	readonly locationSource: WorkbenchWorkspaceLocationSource | undefined;
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly state: ProjectWorkspaceState;
	readonly unreadPresentationIds: ReadonlySet<string>;
}

interface UseWorkbenchSearchPlacesOptions {
	readonly actions: WorkbenchSearchPlaceActions;
	readonly intl: IntlShape;
	readonly runtime: ActionRuntime;
	/** None where the window lists no places, as a test of Actions alone. */
	readonly source: WorkbenchSearchPlacesSource | undefined;
}

const NO_LOCATIONS: ReadonlyMap<string, WorkbenchWorkspaceLocation> = new Map();
const NO_RESULTS: readonly WorkbenchSearchResult[] = [];

/** The window's Agents and Workspaces as results, read again as any of them changes. */
export function useWorkbenchSearchPlaces({
	actions,
	intl,
	runtime,
	source,
}: UseWorkbenchSearchPlacesOptions): readonly WorkbenchSearchResult[] {
	const locationSource = source?.locationSource;
	const otherMachines = source?.otherMachines;
	// One subscription per source: a location source reads only while subscribed, so resubscribing on
	// every render would restart its reads.
	const locationStore = React.useMemo(
		() => ({
			getSnapshot: () => locationSource?.getSnapshot() ?? NO_LOCATIONS,
			subscribe: (listener: () => void) => locationSource?.subscribe(listener) ?? (() => undefined),
		}),
		[locationSource],
	);
	const locations = React.useSyncExternalStore(
		locationStore.subscribe,
		locationStore.getSnapshot,
		locationStore.getSnapshot,
	);
	const readMachines = () => otherMachines?.getSnapshot() ?? null;
	const machines = React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		readMachines,
		readMachines,
	);
	const agentOverviews = source?.agentOverviews;
	const state = source?.state;
	const unreadPresentationIds = source?.unreadPresentationIds;
	return React.useMemo(
		() =>
			agentOverviews === undefined || state === undefined || unreadPresentationIds === undefined
				? NO_RESULTS
				: projectWorkbenchSearchPlaces({
						actions,
						intl,
						runtime,
						snapshot: { agentOverviews, locations, machines, state, unreadPresentationIds },
					}),
		[actions, agentOverviews, intl, locations, machines, runtime, state, unreadPresentationIds],
	);
}
