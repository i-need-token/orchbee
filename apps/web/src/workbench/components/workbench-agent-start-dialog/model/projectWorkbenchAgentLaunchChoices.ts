import { compareAgentsByPopularity } from '@orchbee/workbench-client-protocol';

import {
	projectWorkbenchAgentStartRows,
	type WorkbenchAgentStartCatalogView,
} from './projectWorkbenchAgentStartRows';

/** How many Agents a menu lists itself, before More Agents. */
const LISTED_AGENTS = 5;

interface WorkbenchAgentLaunchChoices<Provider extends string> {
	/** The most used Agents, which the menu lists itself. */
	readonly listed: WorkbenchAgentStartCatalogView<Provider>['agents'];
	/** The others, behind More Agents; none where that would save no row. */
	readonly more: WorkbenchAgentStartCatalogView<Provider>['agents'];
}

/**
 * The Agents a menu starts directly, as the TUI's menus list them and the shared Agent start rows
 * corpus states them: the first Recent, then Installed rows of Start Agent are the most used. Both
 * lists go by popularity, so that starting an Agent moves no row. A provider still being checked or
 * not found is never listed.
 */
export function projectWorkbenchAgentLaunchChoices<Provider extends string>(
	catalog: WorkbenchAgentStartCatalogView<Provider>,
): WorkbenchAgentLaunchChoices<Provider> {
	const rows = projectWorkbenchAgentStartRows(catalog, '', false).rows.flatMap((row) =>
		row.kind === 'provider' && (row.group === 'recent' || row.group === 'installed')
			? [row.providerId]
			: [],
	);
	const startable = catalog.agents
		.filter(({ providerId }) => rows.includes(providerId))
		.sort(compareAgentsByPopularity);
	if (startable.length <= LISTED_AGENTS + 1) return { listed: startable, more: [] };
	const used = rows.slice(0, LISTED_AGENTS);
	return {
		listed: startable.filter(({ providerId }) => used.includes(providerId)),
		more: startable.filter(({ providerId }) => !used.includes(providerId)),
	};
}
