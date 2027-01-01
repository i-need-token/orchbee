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

/** What a person can ask about the usage limit that the Agent in a terminal stopped at. */
export type ProjectedTerminalQuotaResumeRequest = 'decline' | 'resume';

export interface ProjectedTerminalQuotaResumeTarget {
	/** What would change something now; null while the terminal shows no such limit. */
	readonly request: ProjectedTerminalQuotaResumeRequest | null;
	/** Resolves false where the Server did not take it. */
	choose(request: ProjectedTerminalQuotaResumeRequest): Promise<boolean>;
}

const ACTIONS = {
	decline: {
		id: PROJECTED_TERMINAL_ACTION_IDS.quotaResumeDecline,
		title: projectedTerminalMessages.quotaResumeDeclineAction,
	},
	resume: {
		id: PROJECTED_TERMINAL_ACTION_IDS.quotaResumeRequest,
		title: projectedTerminalMessages.quotaResumeRequestAction,
	},
} as const;

/** Asks for the resume after one usage limit, or declines it; each exists only while it changes something. */
export function registerProjectedTerminalQuotaResumeActions(
	typedRuntime: TypedActionRuntime<ProjectedTerminalActionCatalog>,
	scope: ActionScope,
	target: ProjectedTerminalQuotaResumeTarget,
): readonly ActionDisposable[] {
	return (['resume', 'decline'] as const).map((request) =>
		typedRuntime.register(
			scope,
			defineAction({
				...ACTIONS[request],
				category: { id: 'terminal', title: projectedTerminalMessages.actionCategory },
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: () => 'terminal-quota-resume',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: target.request === request ? 'enabled' : 'hidden' }),
				handler: {
					// The request cannot be withdrawn once sent, so cancellation does not stop it.
					execute: async (context) => {
						if (!(await target.choose(request))) {
							return { failure: { code: 'terminal-quota-resume-not-changed' }, kind: 'failed' };
						}
						context.markCommitted();
						return { kind: 'completed' };
					},
				},
				input: noActionInput,
			}),
		),
	);
}
