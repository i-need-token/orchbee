import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { projectedTerminalMessages } from '@orchbee/i18n';

import {
	PROJECTED_TERMINAL_ACTION_IDS,
	type ProjectedTerminalActionCatalog,
} from './projected-terminal-action-ids';

/** The usage-limit notice a terminal's Agent stopped at, as this window can change what follows. */
export interface ProjectedTerminalQuotaResumeTarget {
	/** What a person can ask for now; null while the terminal shows no notice to ask about. */
	readonly choice: 'ask' | 'call-off' | null;
	/** Resolves false when the Server did not apply it. */
	choose(resume: boolean): Promise<boolean>;
}

/**
 * Asking for the resume after one usage limit, and calling it off. Each exists only while it would
 * change something, in the window that types into the terminal.
 */
export function registerProjectedTerminalQuotaResumeActions(
	typedRuntime: TypedActionRuntime<ProjectedTerminalActionCatalog>,
	scope: ActionScope,
	target: ProjectedTerminalQuotaResumeTarget,
): readonly ActionDisposable[] {
	const register = (
		id:
			| typeof PROJECTED_TERMINAL_ACTION_IDS.quotaResumeAsk
			| typeof PROJECTED_TERMINAL_ACTION_IDS.quotaResumeCallOff,
		choice: 'ask' | 'call-off',
		title:
			| typeof projectedTerminalMessages.quotaResumeAskAction
			| typeof projectedTerminalMessages.quotaResumeCallOffAction,
	): ActionDisposable =>
		typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'terminal', title: projectedTerminalMessages.actionCategory },
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: () => 'terminal-quota-resume',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: target.choice === choice ? 'enabled' : 'hidden' }),
				handler: {
					execute: async (context) => {
						if (context.signal.aborted) return { kind: 'cancelled' };
						// The request is the commit: the Server may apply it although its answer is lost.
						context.markCommitted();
						return (await target.choose(choice === 'ask'))
							? { kind: 'completed' }
							: { failure: { code: 'terminal-quota-resume-not-changed' }, kind: 'failed' };
					},
				},
				id,
				input: noActionInput,
				title,
			}),
		);
	return [
		register(
			PROJECTED_TERMINAL_ACTION_IDS.quotaResumeAsk,
			'ask',
			projectedTerminalMessages.quotaResumeAskAction,
		),
		register(
			PROJECTED_TERMINAL_ACTION_IDS.quotaResumeCallOff,
			'call-off',
			projectedTerminalMessages.quotaResumeCallOffAction,
		),
	];
}
