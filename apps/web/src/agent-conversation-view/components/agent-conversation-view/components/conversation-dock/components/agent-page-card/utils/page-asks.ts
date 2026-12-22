import { agentConversationPageMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { AgentPage, AgentPageAsk } from '../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../agent-conversation-policy';

const messages = agentConversationPageMessages;

/** What a page asks, in Orchbee's words, with its answers. */
interface AskWords {
	/** The question, which may name what it is about. */
	readonly question: MessageDescriptor;
	readonly yes: MessageDescriptor;
	readonly no: MessageDescriptor;
	/** Whether a yes takes something away. */
	readonly destructive: boolean;
}

/** What Antigravity CLI asks before it uninstalls a plugin, which it names in the question. */
const UNINSTALL = /^Uninstall plugin "(.+)"\?$/u;
/** The questions the edge of a narrow screen cut, by all that is left of them: what a yes does. */
const CUT: ReadonlyMap<string, string> = new Map([
	['Cancel Project?', 'Cancel project creation?'],
	['Confirm Uninstall?', 'Uninstall plugin'],
	['Discard?', 'Discard changes?'],
	['Switch?', 'Switch? Starts a new conversation'],
]);
/** What is left of such a question behind the name it is about. */
const CUT_REST = / \[(?:Delete|Switch)\?.*$/u;

const ASKS: ReadonlyMap<string, AskWords> = new Map([
	[
		'Cancel project creation?',
		{
			destructive: true,
			no: messages.keepEditing,
			question: messages.askCancelProject,
			yes: messages.discard,
		},
	],
	[
		'Delete?',
		{
			destructive: true,
			no: messages.askCancel,
			question: messages.askDelete,
			yes: messages.delete,
		},
	],
	[
		'Discard changes?',
		{
			destructive: true,
			no: messages.keepEditing,
			question: messages.askDiscard,
			yes: messages.askDiscardYes,
		},
	],
	[
		'Submit',
		{
			destructive: false,
			no: messages.askSubmitReviewNo,
			question: messages.askSubmitReview,
			yes: messages.askSubmitReviewYes,
		},
	],
	[
		'Switch? Starts a new conversation',
		{
			destructive: false,
			no: messages.askCancel,
			question: messages.askSwitch,
			yes: messages.askSwitchTo,
		},
	],
	[
		'Uninstall plugin',
		{
			destructive: true,
			no: messages.askCancel,
			question: messages.askUninstall,
			yes: messages.uninstall,
		},
	],
]);

/** What a page asks and its answers in Orchbee's words; null where it has none. */
export function askWords(question: string): AskWords | null {
	const asked = CUT.get(question) ?? question;
	return ASKS.get(UNINSTALL.test(asked) ? 'Uninstall plugin' : asked) ?? null;
}

/** The name of what a page asks about; null where it asks about itself. */
export function askedName({ about, question }: AgentPageAsk, page: AgentPage): string | null {
	// A question that was cut no longer names the choice it stands beside.
	const beside = CUT.has(question) ? page.rows.find(({ marked }) => marked) : undefined;
	const name = UNINSTALL.exec(question)?.[1] ?? about ?? beside?.text;
	if (name === undefined) return null;
	return withoutDirectionControls(name.replace(/^\[CURRENT\] /u, '').replace(CUT_REST, ''));
}
