import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GitRepositorySummary } from '../../../file-session';
import type { GraphActAvailability } from '../types/graph-act-availability';
import { operationWord } from '../utils/operationWord';

const messages = gitGraphOperationsMessages;

/** What Git is in the middle of, which has to end before it changes anything else. */
export function unlessBusy(summary: GitRepositorySummary | null): GraphActAvailability {
	if (summary === null) return { kind: 'enabled' };
	const { busy, operation } = summary;
	if (operation !== 'none') {
		return {
			kind: 'disabled',
			reason: messages.refusedOperation,
			values: { operation: operationWord(operation) },
		};
	}
	return busy !== null && busy !== 'fetch'
		? { kind: 'disabled', reason: messages.refusedBusy }
		: { kind: 'enabled' };
}
