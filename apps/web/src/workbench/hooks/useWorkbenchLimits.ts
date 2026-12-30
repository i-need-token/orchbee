import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	followWorkbenchShownLimits,
	readWorkbenchShownLimits,
	writeWorkbenchShownLimits,
	type WorkbenchLayoutStorage,
	type WorkbenchShownLimits,
} from '../../workbench-layout-storage';
import { WorkbenchLimitsWatch } from '../model/WorkbenchLimitsWatch';
import type { WorkbenchAgentSource } from '../types/workbench-agent-observation';
import type { WorkbenchLimitsView } from '../types/workbench-limits';
import type { WorkbenchUsage } from '../types/workbench-usage';

interface UseWorkbenchLimitsOptions {
	/** The Agents, whose turns are what moves their accounts' limits. */
	readonly agents: WorkbenchAgentSource | undefined;
	readonly onOpenUsage: () => void;
	/** Where the device keeps which accounts the rail shows. */
	readonly storage: WorkbenchLayoutStorage | undefined;
	/** Absent where the Session does not ask its machines, or the person does not let it. */
	readonly usage: WorkbenchUsage | undefined;
}

/**
 * What the accounts of the person's Agents may still use, read again as the window comes in sight, is
 * used again, and when an Agent begins or ends a turn, and which of them the rail shows.
 */
export function useWorkbenchLimits({
	agents,
	onOpenUsage,
	storage,
	usage,
}: UseWorkbenchLimitsOptions): WorkbenchLimitsView | undefined {
	const limits = React.useMemo(
		() => (usage === undefined ? undefined : new WorkbenchLimitsWatch(usage)),
		[usage],
	);
	React.useEffect(() => {
		if (limits === undefined) return undefined;
		const follow = (): void => limits.show(document.visibilityState === 'visible');
		const working = (): boolean =>
			[...(agents?.getSnapshot().presentations.values() ?? [])].some(
				({ state }) => state === 'working',
			);
		const hear = (): void => limits.hear(working());
		follow();
		hear();
		const ignore = agents?.subscribe(hear);
		document.addEventListener('visibilitychange', follow);
		window.addEventListener('focus', hear);
		return () => {
			ignore?.();
			document.removeEventListener('visibilitychange', follow);
			window.removeEventListener('focus', hear);
			limits.show(false);
		};
	}, [agents, limits]);
	const [choice, setChoice] = React.useState(() => readWorkbenchShownLimits(storage));
	React.useEffect(() => followWorkbenchShownLimits(storage, setChoice), [storage]);
	const onChoose = useMemoizedFn((next: WorkbenchShownLimits) => {
		setChoice(next);
		writeWorkbenchShownLimits(storage, next);
	});
	const openUsage = useMemoizedFn(onOpenUsage);
	return React.useMemo(
		() => (limits === undefined ? undefined : { choice, limits, onChoose, onOpenUsage: openUsage }),
		[choice, limits, onChoose, openUsage],
	);
}
