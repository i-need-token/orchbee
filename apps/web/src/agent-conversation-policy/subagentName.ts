/**
 * The name of a subagent out of what Antigravity CLI calls it, which has its type before that. Null
 * for one that has only the type of a subagent like the Agent itself.
 */
export function subagentName(called: string): string | null {
	return called === 'self' ? null : called.replace(/^\S+: /u, '');
}
