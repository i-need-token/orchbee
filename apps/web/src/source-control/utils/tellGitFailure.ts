import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import type { FileError, FileWorkspaceSession } from '../../file-session';
import type { SourceControlNotifications } from '../types/source-control-ports';
import { gitFailureNotice, type GitFailureButton } from './gitFailureNotice';

const LABELS = {
	'open-git-log': sourceControlMessages.errorOpenGitLog,
	'show-changes': sourceControlMessages.errorShowChanges,
} as const satisfies Record<GitFailureButton, unknown>;

/**
 * Tells a Git request of a session that failed, on a card with the buttons VS Code's Git gives the
 * failure. One that was cancelled tells nothing.
 */
export function tellGitFailure(
	notifications: SourceControlNotifications,
	intl: IntlShape,
	session: Pick<FileWorkspaceSession, 'terminal' | 'workspaceId'>,
	error: FileError,
): void {
	if (error.code === 'cancelled') return;
	const { buttons, message, severity } = gitFailureNotice(intl, error);
	const labels = buttons.map((button) => intl.formatMessage(LABELS[button]));
	void notifications.notify({ buttons: labels, message, severity }).then((outcome) => {
		if (outcome.kind !== 'chosen') return;
		if (buttons[outcome.index] === 'show-changes') notifications.showChanges(session.workspaceId);
		else notifications.showGitOutput(session);
	});
}
