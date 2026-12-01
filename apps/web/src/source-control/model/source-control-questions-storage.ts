import { z } from 'zod';

import type { FileRecordStorage } from '../../file-session';

const AUTOFETCH_QUESTION_STORAGE_KEY = 'orchbee:source-control:autofetch-question:v1';
const BRANCH_PUBLISH_QUESTION_STORAGE_KEY = 'orchbee:source-control:branch-publish-question:v1';
const LEGACY_GIT_WARNING_STORAGE_KEY = 'orchbee:source-control:legacy-git-warning:v1';
const REBASED_BRANCH_QUESTION_STORAGE_KEY = 'orchbee:source-control:rebased-branch-question:v1';
const WINDOWS_GIT_WARNING_STORAGE_KEY = 'orchbee:source-control:windows-git-warning:v1';

/** The questions and warnings an answer can keep from being shown again. */
export type SourceControlQuestion =
	| 'autofetch'
	| 'branch-publish'
	| 'legacy-git'
	| 'rebased-branch'
	| 'windows-git';

const StoredQuestionSchema = z.strictObject({ answered: z.literal(true) });

function questionKey(question: SourceControlQuestion): string {
	switch (question) {
		case 'autofetch':
			return AUTOFETCH_QUESTION_STORAGE_KEY;
		case 'branch-publish':
			return BRANCH_PUBLISH_QUESTION_STORAGE_KEY;
		case 'legacy-git':
			return LEGACY_GIT_WARNING_STORAGE_KEY;
		case 'rebased-branch':
			return REBASED_BRANCH_QUESTION_STORAGE_KEY;
		case 'windows-git':
			return WINDOWS_GIT_WARNING_STORAGE_KEY;
	}
}

/** Whether the person answered the question so that it needs no showing again. */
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

/** Keeps that the question needs no showing again. */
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
