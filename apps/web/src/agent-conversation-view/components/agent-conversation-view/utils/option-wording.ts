import { agentConversationRequestsMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { AgentConversationSource, ApprovalOption } from '../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../agent-conversation-policy';

/** An option in Orchbee's words, with the values its message takes. */
export interface OptionWording {
	readonly message: MessageDescriptor;
	readonly values: Readonly<Record<string, string>>;
}

const messages = agentConversationRequestsMessages;
/** The longest beginning of a command an option names; the Agent's own words below it say the rest. */
const START_LENGTH = 40;

function worded(
	message: MessageDescriptor,
	values: Readonly<Record<string, string>> = {},
): OptionWording {
	return { message, values };
}

function commandStart(start: string): Readonly<Record<string, string>> {
	const shown = [...withoutDirectionControls(start)];
	const cut = shown.length > START_LENGTH;
	return { start: cut ? `${shown.slice(0, START_LENGTH).join('')}…` : shown.join('') };
}

/**
 * How an approval's option reads in Orchbee's words where Orchbee can tell what it does, with what
 * it allows beyond what is asked; null keeps the Agent's words alone.
 */
export function approvalOptionWording({ kind, scope }: ApprovalOption): OptionWording | null {
	switch (kind) {
		case 'allow-once':
			return worded(messages.optionAllowOnce);
		case 'allow-always':
			if (scope === null) return worded(messages.optionAllowAlways);
			return scope.kind === 'outside'
				? worded(messages.optionAllowAlwaysOutside)
				: worded(messages.optionAllowAlwaysCommands, commandStart(scope.start));
		case 'allow-session':
			return scope?.kind === 'commands'
				? worded(messages.optionAllowSessionCommands, commandStart(scope.start))
				: worded(messages.optionAllowSession);
		case 'inspect':
			return worded(messages.optionInspect);
		case 'reject':
			return worded(messages.optionDecline);
		case 'reject-always':
			return worded(messages.optionDeclineAlways);
		case 'reject-session':
			return worded(messages.optionDeclineSession);
		case 'reject-with-feedback':
			return worded(messages.optionDeclineFeedback);
		case 'trust':
			return worded(messages.optionTrust);
		case 'trust-not':
			return worded(messages.optionTrustNot);
		case 'other':
			return null;
	}
}

/**
 * How a plan review's option reads in Orchbee's words, as each Agent's options mean: Codex carries
 * the plan out or stays in Plan mode; Claude Code approves with or without asking before each edit,
 * or goes on planning; Antigravity CLI has the file it wrote approved, or writes it anew.
 */
export function planOptionWording(
	option: ApprovalOption,
	source: AgentConversationSource,
): OptionWording | null {
	if (source === 'antigravity') {
		return worded(declines(option) ? messages.planChange : messages.planApprove);
	}
	switch (option.kind) {
		case 'allow-always':
			return worded(messages.planApproveAuto);
		case 'allow-once':
			return worded(source === 'codex' ? messages.planGo : messages.planApproveAsk);
		case 'allow-session':
			return worded(messages.optionAllowSession);
		case 'reject':
			return worded(source === 'codex' ? messages.planStay : messages.planKeepPlanning);
		case 'reject-with-feedback':
			return worded(messages.planKeepPlanning);
		case 'inspect':
		case 'reject-always':
		case 'reject-session':
		case 'trust':
		case 'trust-not':
		case 'other':
			return null;
	}
}

/** Whether choosing an option declines what the Agent asked. */
export function declines(option: ApprovalOption): boolean {
	return option.kind.startsWith('reject');
}
