import { z } from 'zod';

import type { FileRecordStorage } from '../../file-session';

const AUTOFETCH_QUESTION_STORAGE_KEY = 'orchbee:source-control:autofetch-question:v1';

const StoredAutofetchQuestionSchema = z.strictObject({ answered: z.literal(true) });

/** Whether the person answered the autofetch question, other than with Ask Me Later. */
export function isAutofetchQuestionAnswered(storage: FileRecordStorage | undefined): boolean {
	if (storage === undefined) return false;
	try {
		const serializedValue = storage.getItem(AUTOFETCH_QUESTION_STORAGE_KEY);
		if (serializedValue === null) return false;
		return StoredAutofetchQuestionSchema.safeParse(JSON.parse(serializedValue)).success;
	} catch {
		return false;
	}
}

/** Keeps that the autofetch question needs no asking again. */
export function keepAutofetchQuestionAnswered(storage: FileRecordStorage | undefined): void {
	try {
		storage?.setItem(AUTOFETCH_QUESTION_STORAGE_KEY, JSON.stringify({ answered: true }));
	} catch {
		// Device-local view memory is best effort: the run remembers the answer as well.
	}
}
