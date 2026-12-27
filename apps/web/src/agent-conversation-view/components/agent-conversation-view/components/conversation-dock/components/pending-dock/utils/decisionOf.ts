import type { ApprovalOption } from '../../../../../../../../agent-conversation-model';

/** Options that come down to yes or no, for this once, with the others that do more than that. */
export interface Decision {
	readonly yes: ApprovalOption;
	readonly no: ApprovalOption;
	/** What allows or declines for longer, or declines with a word on it, in the Agent's order. */
	readonly more: readonly ApprovalOption[];
}

/**
 * The yes and the no among an approval's options, which two buttons can stand for; null where they
 * ask for more than that, as ones Orchbee does not know, or one the Agent marks dangerous.
 */
export function decisionOf(options: readonly ApprovalOption[]): Decision | null {
	if (options.some(({ danger, kind }) => danger || kind === 'inspect' || kind === 'other')) {
		return null;
	}
	const yes = options.find(({ kind }) => kind === 'allow-once' || kind === 'trust');
	const no =
		options.find(({ kind }) => kind === 'reject' || kind === 'trust-not') ??
		options.find(({ kind }) => kind === 'reject-with-feedback');
	if (yes === undefined || no === undefined) return null;
	return { more: options.filter((option) => option !== yes && option !== no), no, yes };
}
