import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	followWorkbenchShownLimits,
	readWorkbenchShownLimits,
	writeWorkbenchShownLimits,
	type WorkbenchLayoutStorage,
	type WorkbenchShownLimits,
} from '../../workbench-layout-storage';
import type { UserSettingsControl } from '../../user-settings';
import { WorkbenchLimitsWatch } from '../model/WorkbenchLimitsWatch';
import type { WorkbenchAgentSource } from '../types/workbench-agent-observation';
import type { WorkbenchLimitsView } from '../types/workbench-limits';
import type { WorkbenchUsage } from '../types/workbench-usage';
import { allowsPlanLimits } from '../utils/allowsPlanLimits';
import { limitsAgents } from '../utils/limitsAgents';

interface UseWorkbenchLimitsOptions {
	/** The Agents, whose turns are what moves their accounts' limits. */
	readonly agents: WorkbenchAgentSource | undefined;
	/** The machine a terminal runs on, by its Presentation ID. */
	readonly machineOf: (presentationId: string) => string;
	readonly onOpenUsage: () => void;
	/** Hold whether an open Agent is asked without a press. */
	readonly settings: UserSettingsControl | undefined;
	/** Where the device keeps which accounts the rail shows. */
	readonly storage: WorkbenchLayoutStorage | undefined;
	/** Absent where the Session does not ask its machines, or the person does not let it. */
	readonly usage: WorkbenchUsage | undefined;
}

/**
 * What the accounts of the person's Agents may still use, read again as the window comes in sight, is
 * used again, and when an Agent begins or ends a turn, asked for while one is open, and which of them
 * the rail shows.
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
		// No Agent is asked by itself for what the rail does not show.
		const asks = !choice.off && allowsPlanLimits(settings, 'agents.plan_limits_auto_refresh');
		limits?.hear(asks ? now : { ...now, open: new Map() }, choice.hidden);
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
			limits.close();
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
