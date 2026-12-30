import type { WorkbenchAgentObservation } from '../types/workbench-agent-observation';
import type { LimitsAgents } from '../types/workbench-limits';

/** What the Agents in `presentations` do now, as far as their accounts' limits hang on it. */
export function limitsAgents(
	presentations: ReadonlyMap<string, WorkbenchAgentObservation>,
	machineOf: (presentationId: string) => string,
): LimitsAgents {
	const codex = new Map<string, number | undefined>();
	let working = false;
	for (const [presentationId, { agent, displayStateSince, state }] of presentations) {
		working ||= state === 'working';
		if (agent !== 'codex') continue;
		const machine = machineOf(presentationId);
		const since = codex.get(machine);
		codex.set(
			machine,
			since === undefined || displayStateSince === undefined
				? (since ?? displayStateSince)
				: Math.max(since, displayStateSince),
		);
	}
	return { codex, working };
}
