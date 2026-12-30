import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	followWorkbenchShownLimits,
	readWorkbenchShownLimits,
	writeWorkbenchShownLimits,
	type WorkbenchLayoutStorage,
	type WorkbenchShownLimits,
} from '../../workbench-layout-storage';
import { readSetting, type UserSettingsControl } from '../../user-settings';
import { WorkbenchLimitsWatch } from '../model/WorkbenchLimitsWatch';
import type { WorkbenchAgentSource } from '../types/workbench-agent-observation';
import type { WorkbenchLimitsView } from '../types/workbench-limits';
import type { WorkbenchUsage } from '../types/workbench-usage';
import { limitsAgents } from '../utils/limitsAgents';

interface UseWorkbenchLimitsOptions {
	/** The Agents, whose turns are what moves their accounts' limits. */
	readonly agents: WorkbenchAgentSource | undefined;
	/** The machine a terminal runs on, by its Presentation ID. */
	readonly machineOf: (presentationId: string) => string;
	readonly onOpenUsage: () => void;
	/** Hold whether an Agent is to say the limits without a press. */
	readonly settings: UserSettingsControl | undefined;
	/** Where the device keeps which accounts the rail shows. */
	readonly storage: WorkbenchLayoutStorage | undefined;
	/** Absent where the Session does not ask its machines. */
	readonly usage: WorkbenchUsage | undefined;
}

/**
 * What the accounts of the person's Agents may still use, read again as the window comes in sight, is
 * used again, and when an Agent begins or ends a turn, and which of them the rail shows.
 */
export function useWorkbenchLimits({
	agents,
	machineOf,
	onOpenUsage,
	settings,
	storage,
	usage,
}: UseWorkbenchLimitsOptions): WorkbenchLimitsView | undefined {
	const limits = React.useMemo(
		() => (usage === undefined ? undefined : new WorkbenchLimitsWatch(usage)),
		[usage],
	);
	const [choice, setChoice] = React.useState(() => readWorkbenchShownLimits(storage));
	const hear = useMemoizedFn((): void => {
		const now = limitsAgents(agents?.getSnapshot().presentations ?? new Map(), machineOf);
		const reads = readSetting(settings?.getSnapshot().snapshot ?? null, 'agents.plan_limits');
		// No Agent is asked for what the person does not want to see.
		const unseen = reads === false || choice.off;
		limits?.hear(unseen ? { ...now, open: new Map() } : now, choice.hidden);
	});
	React.useEffect(() => {
		if (limits === undefined) return undefined;
		const follow = (): void => limits.show(document.visibilityState === 'visible');
		follow();
		hear();
		const ignore = agents?.subscribe(hear);
		const forget = settings?.subscribe(hear);
		document.addEventListener('visibilitychange', follow);
		window.addEventListener('focus', hear);
		return () => {
			ignore?.();
			forget?.();
			document.removeEventListener('visibilitychange', follow);
			window.removeEventListener('focus', hear);
			limits.show(false);
		};
	}, [agents, hear, limits, settings]);
	React.useEffect(hear, [choice, hear]);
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
