import type { WorkbenchAgentObservation } from '../types/workbench-agent-observation';
import type { LimitsAgents } from '../types/workbench-limits';

/** What the Agents in `presentations` do now, as far as their accounts' limits hang on it. */
export function limitsAgents(
	presentations: ReadonlyMap<string, WorkbenchAgentObservation>,
	machineOf: (presentationId: string) => string,
): LimitsAgents {
	const open = new Map<string, Map<string, number | undefined>>();
	let working = false;
	for (const [presentationId, { agent, displayStateSince, state }] of presentations) {
		working ||= state === 'working';
		const machine = machineOf(presentationId);
		const agents = open.get(machine) ?? new Map<string, number | undefined>();
		const since = agents.get(agent);
		agents.set(
			agent,
			since === undefined || displayStateSince === undefined
				? (since ?? displayStateSince)
				: Math.min(since, displayStateSince),
		);
		open.set(machine, agents);
	}
	return { open, working };
}
