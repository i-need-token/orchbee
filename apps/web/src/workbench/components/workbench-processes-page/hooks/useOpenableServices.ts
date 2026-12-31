import * as React from 'react';

import { usePageInSight } from '../../../hooks/usePageInSight';
import type { WorkbenchServicesSource } from '../../../types/workbench-processes-page';
import { subscribeToNothing } from '../../../utils/subscribeToNothing';
import { pageMachines } from '../model/page-machines';
import { pageTerminals } from '../model/pageTerminals';
import { portRows, type WorkspaceItem } from '../model/port-rows';
import { useShownReport } from './useShownReport';

/**
 * The services a person can open, under their Workspaces, those of `workspaceId` first. They are read
 * only while `shown`. None is of a machine that is out of reach, whose services may have ended.
 */
export function useOpenableServices(
	{ otherMachines, processes, terminals }: WorkbenchServicesSource,
	workspaceId: string | null,
	shown: boolean,
): readonly WorkspaceItem[] {
	const report = useShownReport(processes.ports({ others: false }), usePageInSight(shown));
	const named = React.useSyncExternalStore(terminals.subscribe, terminals.getSnapshot);
	const known = React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		() => otherMachines?.getSnapshot() ?? null,
	);
	return React.useMemo(() => {
		if (report === null) return [];
		return portRows({
			filter: null,
			machines: pageMachines(report.machines, known),
			report,
			terminals: pageTerminals(named),
			workspaceId,
		}).flatMap((item) => {
			if (item.kind !== 'workspace') return [];
			const rows = item.rows.filter(({ stale }) => !stale);
			return rows.length === 0 ? [] : [{ ...item, rows }];
		});
	}, [known, named, report, workspaceId]);
}
