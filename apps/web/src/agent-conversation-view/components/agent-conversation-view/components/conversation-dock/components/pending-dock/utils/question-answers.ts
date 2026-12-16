import type {
	ConversationQuestion,
	ConversationQuestionAnswer,
	ConversationQuestionSet,
} from '../../../../../../../../agent-conversation-model';
import type { QuestionDraft, RequestDraft } from '../types/request-draft';
import { questionDraftOf } from './request-drafts';

/** The person's own answer to a question, where it counts as chosen and holds words. */
function ownAnswer(question: ConversationQuestion, answer: QuestionDraft): string | null {
	const counts = question.options.length === 0 || answer.otherChosen;
	const text = answer.other.trim();
	return counts && text !== '' ? text : null;
}

/** How many answers the person chose for a question, their own among them. */
export function chosenCount(question: ConversationQuestion, answer: QuestionDraft): number {
	return answer.chosen.length + (ownAnswer(question, answer) === null ? 0 : 1);
}

/** Whether the person answered a question. */
export function answered(question: ConversationQuestion, answer: QuestionDraft): boolean {
	return chosenCount(question, answer) > 0;
}

/** The questions the person has not answered yet, by their place in the set. */
export function unansweredQuestions(
	set: ConversationQuestionSet,
	draft: RequestDraft,
): readonly number[] {
	const places: number[] = [];
	set.questions.forEach((question, index) => {
		if (!answered(question, questionDraftOf(draft, question.id))) places.push(index);
	});
	return places;
}

/** The answers to send: one for each question the person answered, with their note. */
export function answersOf(
	set: ConversationQuestionSet,
	draft: RequestDraft,
): readonly ConversationQuestionAnswer[] {
	const answers: ConversationQuestionAnswer[] = [];
	for (const question of set.questions) {
		const answer = questionDraftOf(draft, question.id);
		if (!answered(question, answer)) continue;
		const known = new Set(question.options.map((option) => option.id));
		const note = answer.note?.trim() ?? '';
		answers.push({
			note: question.allowsNote && note !== '' ? note : null,
			optionIds: answer.chosen.filter((id) => known.has(id)),
			other: ownAnswer(question, answer),
			questionId: question.id,
		});
	}
	return answers;
}
