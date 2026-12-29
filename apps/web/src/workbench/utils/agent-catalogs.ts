import type { WorkbenchAgentCatalogSource } from '../types/workbench-agent-start';
import type { WorkbenchAuthority } from '../types/workbench-authority';

/** How a level's machine names this computer. */
export const THIS_COMPUTER = 'local';

/**
 * The catalog of the Agents on `machine`, which this window reads from then on; undefined where the
 * Session does not tell that machine's.
 */
export function agentCatalogOn(
	{
		agentCatalog,
		machineAgentCatalogs,
	}: Pick<WorkbenchAuthority, 'agentCatalog' | 'machineAgentCatalogs'>,
	machine: string,
): WorkbenchAgentCatalogSource | undefined {
	return machine === THIS_COMPUTER ? agentCatalog : machineAgentCatalogs?.on(machine);
}
