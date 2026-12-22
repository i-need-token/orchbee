import type { ConversationQuestion } from '../../../../../../../../agent-conversation-model';
import type { QuestionDraft, RequestDraft } from '../types/request-draft';

const EMPTY_DRAFT: RequestDraft = {
	answers: {},
	command: null,
	failure: null,
	feedback: '',
	feedbackOption: null,
	question: 0,
	sent: null,
};

const EMPTY_QUESTION: QuestionDraft = { chosen: [], note: null, other: '', otherChosen: false };

/** What the person did with a request so far; nothing for one they have not touched. */
export function draftOf(
	drafts: ReadonlyMap<string, RequestDraft>,
	requestId: string,
): RequestDraft {
	return drafts.get(requestId) ?? EMPTY_DRAFT;
}

/** What the person did with a question so far, here or before that on the Agent's own screen. */
export function questionDraftOf(
	draft: RequestDraft,
	{ begun, id }: ConversationQuestion,
): QuestionDraft {
	const here = draft.answers[id];
	if (here !== undefined || begun === undefined) return here ?? EMPTY_QUESTION;
	const { optionIds, other } = begun;
	return { chosen: optionIds, note: null, other: other ?? '', otherChosen: other !== null };
}

/** What the person typed into a request and did not send, each piece apart, in the card's order. */
export function typedText(draft: RequestDraft): string | null {
	if (draft.sent !== null) return null;
	const pieces: string[] = [];
	if (draft.command !== null && draft.command.trim() !== '') pieces.push(draft.command.trim());
	if (draft.feedbackOption !== null && draft.feedback.trim() !== '') {
		pieces.push(draft.feedback.trim());
	}
	for (const answer of Object.values(draft.answers)) {
		if (answer.other.trim() !== '') pieces.push(answer.other.trim());
		if (answer.note !== null && answer.note.trim() !== '') pieces.push(answer.note.trim());
	}
	return pieces.length === 0 ? null : pieces.join('\n\n');
}
