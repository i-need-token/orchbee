import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	readExcludedTimelineSources,
	writeExcludedTimelineSources,
	type TimelineFilterStorage,
} from '../model/timeline-filter-storage';
import type { TimelineMemory } from '../model/TimelineMemory';
import { TimelineModel, type TimelineState } from '../model/TimelineModel';
import type { TimelineFollowing, TimelineSource } from '../types/timeline';

interface TimelineModelOptions {
	/** What the overlay's active tab is of. */
	readonly following: TimelineFollowing;
	/** What the timeline of the files shown keeps; null while there are none to show. */
	readonly memory: TimelineMemory | null;
	/** Whether the section shows its items. */
	readonly shown: boolean;
	/** The session's sources. */
	readonly sources: readonly TimelineSource[];
	readonly storage: TimelineFilterStorage | undefined;
}

interface TimelineModelView {
	/** The timeline of the files shown; null without any and before the first one is built. */
	readonly model: TimelineModel | null;
	readonly state: TimelineState | null;
	/** Leaves a source out of the timeline, or takes it back in, in every Workspace. */
	readonly toggleSource: (source: string) => void;
}

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * The timeline of the files it is given, built before the browser paints so that one shown again is
 * there in its first frame. Other files or other sources build another model; what the files' memory
 * keeps and the filter stay.
 */
export function useTimelineModel({
	following,
	memory,
	shown,
	sources,
	storage,
}: TimelineModelOptions): TimelineModelView {
	const [filter] = React.useState(() => ({ excluded: readExcludedTimelineSources(storage) }));
	const [model, setModel] = React.useState<TimelineModel | null>(null);
	React.useLayoutEffect(() => {
		if (memory === null) return undefined;
		const built = new TimelineModel({ excluded: filter.excluded, memory });
		built.setSources(sources);
		setModel(built);
		return () => {
			setModel(null);
			built.dispose();
		};
	}, [filter, memory, sources]);
	React.useLayoutEffect(() => model?.follow(following), [following, model]);
	React.useLayoutEffect(() => model?.setShown(shown), [model, shown]);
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
