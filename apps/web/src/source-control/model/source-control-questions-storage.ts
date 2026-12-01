import { z } from 'zod';

import type { FileRecordStorage } from '../../file-session';

const AUTOFETCH_QUESTION_STORAGE_KEY = 'orchbee:source-control:autofetch-question:v1';
const BRANCH_PUBLISH_QUESTION_STORAGE_KEY = 'orchbee:source-control:branch-publish-question:v1';
const REBASED_BRANCH_QUESTION_STORAGE_KEY = 'orchbee:source-control:rebased-branch-question:v1';

/** The questions an answer can keep from being asked again. */
export type SourceControlQuestion = 'autofetch' | 'branch-publish' | 'rebased-branch';

const StoredQuestionSchema = z.strictObject({ answered: z.literal(true) });

function questionKey(question: SourceControlQuestion): string {
	switch (question) {
		case 'autofetch':
			return AUTOFETCH_QUESTION_STORAGE_KEY;
		case 'branch-publish':
			return BRANCH_PUBLISH_QUESTION_STORAGE_KEY;
		case 'rebased-branch':
			return REBASED_BRANCH_QUESTION_STORAGE_KEY;
	}
}

/** Whether the person answered the question so that it needs no asking again. */
export function isSourceControlQuestionAnswered(
	storage: FileRecordStorage | undefined,
	question: SourceControlQuestion,
): boolean {
	if (storage === undefined) return false;
	try {
		const serializedValue = storage.getItem(questionKey(question));
		if (serializedValue === null) return false;
		return StoredQuestionSchema.safeParse(JSON.parse(serializedValue)).success;
	} catch {
		return false;
	}
}

/** Keeps that the question needs no asking again. */
export function keepSourceControlQuestionAnswered(
	storage: FileRecordStorage | undefined,
	question: SourceControlQuestion,
): void {
	try {
		storage?.setItem(questionKey(question), JSON.stringify({ answered: true }));
	} catch {
		// Device-local view memory is best effort: the run remembers the answer as well.
	}
}
