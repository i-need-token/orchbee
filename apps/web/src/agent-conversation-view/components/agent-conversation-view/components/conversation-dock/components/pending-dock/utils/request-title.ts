import { agentConversationRequestsMessages, type IntlShape } from '@orchbee/i18n';

import type {
	ConversationApprovalSubject,
	PendingRequest,
} from '../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../agent-conversation-policy';
import {
	fileName as pathName,
	firstLine,
	firstMarkdownLine,
} from '../../../../../utils/conversation-format';

const messages = agentConversationRequestsMessages;

function fileName(path: string): string {
	return withoutDirectionControls(pathName(path));
}

/** An approval's title: what it asks, in a question; the Agent's own words for a choice of its own. */
export function approvalTitle(intl: IntlShape, subject: ConversationApprovalSubject): string {
	switch (subject.kind) {
		case 'command':
			return intl.formatMessage(messages.titleRun);
		case 'edit':
			return intl.formatMessage(messages.titleEdit, { name: fileName(subject.path) });
		case 'create':
			return intl.formatMessage(messages.titleCreate, { name: fileName(subject.path) });
		case 'delete':
			return intl.formatMessage(messages.titleDelete, { name: fileName(subject.path) });
		case 'access':
			return intl.formatMessage(subject.reads ? messages.titleRead : messages.titleAccess, {
				name: fileName(subject.path),
			});
		case 'move':
			return intl.formatMessage(messages.titleMove, {
				name: fileName(subject.path),
				target: fileName(subject.destination),
			});
		case 'tool':
			return subject.server === null
				? intl.formatMessage(messages.titleTool, { tool: withoutDirectionControls(subject.name) })
				: intl.formatMessage(messages.titleMcp, {
						server: withoutDirectionControls(subject.server),
						tool: withoutDirectionControls(subject.name),
					});
		case 'trust':
			return intl.formatMessage(messages.titleTrust);
		case 'other':
			return withoutDirectionControls(subject.question);
	}
}

/** What a card asks of a plan of the Agent `agent`'s, by the plan's name where it has one. */
export function planTitle(intl: IntlShape, name: string | null, agent: string): string {
	return name === null
		? intl.formatMessage(messages.planReady, { agent })
		: intl.formatMessage(messages.planReadyNamed, { agent, name: withoutDirectionControls(name) });
}

/**
 * A request's title in one line, as a screen reader announces its arrival, naming the Agent
 * `agent` where the title names it.
 */
export function requestTitle(intl: IntlShape, request: PendingRequest, agent: string): string {
	switch (request.kind) {
		case 'approval':
			return firstLine(approvalTitle(intl, request.approval.subject));
		case 'plan-review':
			return planTitle(intl, request.review.name, agent);
		case 'question':
			return withoutDirectionControls(
				firstMarkdownLine(request.questions.questions[0]?.title ?? ''),
			);
	}
}
