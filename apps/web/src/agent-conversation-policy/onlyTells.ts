import type { AgentPage } from '../agent-conversation-model';

/**
 * Whether a page of the Agent's only says what the Agent is busy with, as that it signs in, with
 * nothing to do on it.
 */
export function onlyTells({ actions, ask, closable, field, form, rows, tabs }: AgentPage): boolean {
	const offers =
		actions.length > 0 ||
		tabs.length > 0 ||
		rows.some(({ kind }) => kind === 'button' || kind === 'choice');
	return !closable && !offers && ask === null && field === null && form.length === 0;
}
