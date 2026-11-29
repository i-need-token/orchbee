import { sessionSwitcherMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchSessionCalls } from '../model/workbench-session-rows';

/**
 * What a Session in the background asks for, one line for each kind most urgent first, each naming
 * the Session by `session`, its label.
 */
export function formatWorkbenchSessionCalls(
	intl: IntlShape,
	session: string,
	calls: WorkbenchSessionCalls,
): string[] {
	const lines: string[] = [];
	if (calls.attention > 0) {
		lines.push(
			intl.formatMessage(sessionSwitcherMessages.backgroundAttention, {
				count: calls.attention,
				session,
			}),
		);
	}
	if (calls.failed > 0) {
		lines.push(
			intl.formatMessage(sessionSwitcherMessages.backgroundFailed, {
				count: calls.failed,
				session,
			}),
		);
	}
	if (calls.finished > 0) {
		lines.push(
			intl.formatMessage(sessionSwitcherMessages.backgroundFinished, {
				count: calls.finished,
				session,
			}),
		);
	}
	return lines;
}
