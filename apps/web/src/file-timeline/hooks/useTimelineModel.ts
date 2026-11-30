import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileWorkspaceSession } from '../../file-session';
import {
	readExcludedTimelineSources,
	writeExcludedTimelineSources,
	type TimelineFilterStorage,
} from '../model/timeline-filter-storage';
import { timelineMemoryOf } from '../model/timelineMemoryOf';
import { TimelineModel, type TimelineState } from '../model/TimelineModel';
import type { TimelineFollowing, TimelineSource } from '../types/timeline';

interface TimelineModelOptions {
	/** What the overlay's active tab is of. */
	readonly following: TimelineFollowing;
	/** The active Workspace's file session; null while there is none to show. */
	readonly session: FileWorkspaceSession | null;
	/** Whether the section shows its items. */
	readonly shown: boolean;
	/** The session's sources. */
	readonly sources: readonly TimelineSource[];
	readonly storage: TimelineFilterStorage | undefined;
}

interface TimelineModelView {
	/** The model over the session; null without a session and before the first one is built. */
	readonly model: TimelineModel | null;
	readonly state: TimelineState | null;
	/** Leaves a source out of the timeline, or takes it back in, in every Workspace. */
	readonly toggleSource: (source: string) => void;
}

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * The timeline over the session it is given. Another session or other sources build another model;
 * the timeline a Workspace has pinned and the filter stay.
 */
export function useTimelineModel({
	following,
	session,
	shown,
	sources,
	storage,
}: TimelineModelOptions): TimelineModelView {
	const [filter] = React.useState(() => ({ excluded: readExcludedTimelineSources(storage) }));
	const [model, setModel] = React.useState<TimelineModel | null>(null);
	React.useEffect(() => {
		if (session === null) return undefined;
		const built = new TimelineModel({
			excluded: filter.excluded,
			memory: timelineMemoryOf(session),
		});
		built.setSources(sources);
		setModel(built);
		return () => {
			setModel(null);
			built.dispose();
		};
	}, [filter, session, sources]);
	React.useEffect(() => model?.follow(following), [following, model]);
	React.useEffect(() => model?.setShown(shown), [model, shown]);
	const toggleSource = useMemoizedFn((source: string) => {
		const excluded = new Set(filter.excluded);
		if (!excluded.delete(source)) excluded.add(source);
		filter.excluded = excluded;
		writeExcludedTimelineSources(storage, excluded);
		model?.setExcluded(excluded);
	});
	const state = React.useSyncExternalStore(
		model === null ? subscribeToNothing : model.subscribe,
		() => model?.state ?? null,
	);
	return { model, state, toggleSource };
}
