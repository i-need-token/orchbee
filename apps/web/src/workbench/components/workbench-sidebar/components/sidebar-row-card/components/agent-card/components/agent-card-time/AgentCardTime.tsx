import { useSyncExternalStore, type ReactNode } from 'react';

import { useAgentStateClock } from '../../../../../../hooks/useAgentStateClock';
import { formatAgentStateTimeShort } from '../../../../../../utils/agent-state-time';

interface AgentCardTimeProps {
	/** When the Agent's state began, in Unix milliseconds. */
	readonly since: number;
}

/** How long an Agent's state has lasted, after the state's word; nothing in its first minute. */
export function AgentCardTime({ since }: AgentCardTimeProps): ReactNode {
	const clock = useAgentStateClock();
	const read = (): string => formatAgentStateTimeShort(clock.time() - since);
	const text = useSyncExternalStore(clock.subscribe, read, read);
	return text === '' ? null : ` · ${text}`;
}
