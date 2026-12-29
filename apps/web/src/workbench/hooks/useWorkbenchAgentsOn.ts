import * as React from 'react';

import type { WorkbenchAgentsOn } from '../types/workbench-agent-start';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchMachineLevels } from '../types/workbench-other-machines';
import { THIS_COMPUTER } from '../utils/agent-catalogs';
import { subscribeToNothing } from '../utils/subscribeToNothing';

const NONE: ReturnType<NonNullable<WorkbenchAuthority['machineAgentCatalogs']>['getSnapshot']> =
	new Map();

/**
 * The Agents of each machine, for the menus that list what a start there can choose; a new function
 * whenever any of them changes. A menu lists them as it opens, so this window reads the Agents of
 * every machine a Workspace or a terminal of the Session is on, `levels`, before one does.
 */
export function useWorkbenchAgentsOn(
	{
		agentCatalog,
		machineAgentCatalogs,
	}: Pick<WorkbenchAuthority, 'agentCatalog' | 'machineAgentCatalogs'>,
	levels: WorkbenchMachineLevels | null,
): WorkbenchAgentsOn {
	const readHere = () => agentCatalog?.getSnapshot() ?? null;
	const here = React.useSyncExternalStore(
		agentCatalog?.subscribe ?? subscribeToNothing,
		readHere,
		readHere,
	);
	const readThere = machineAgentCatalogs?.getSnapshot ?? (() => NONE);
	const there = React.useSyncExternalStore(
		machineAgentCatalogs?.subscribe ?? subscribeToNothing,
		readThere,
		readThere,
	);
	React.useEffect(() => {
		if (levels === null) return;
		const used = new Set([...Object.values(levels.workspaces), ...Object.keys(levels.counts)]);
		used.delete(THIS_COMPUTER);
		for (const machine of used) machineAgentCatalogs?.on(machine);
	}, [levels, machineAgentCatalogs]);
	const tellsHere = agentCatalog !== undefined;
	const tellsThere = machineAgentCatalogs !== undefined;
	return React.useMemo(
		() => (machine) => {
			if (machine === THIS_COMPUTER) return tellsHere ? here : undefined;
			return tellsThere ? (there.get(machine) ?? null) : undefined;
		},
		[here, tellsHere, tellsThere, there],
	);
}
