import { sourceControlMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type { FileError } from '../../file-session';

/** What a card that tells of a failure offers: what Git ran and wrote, or the changes it left. */
export type GitFailureButton = 'open-git-log' | 'show-changes';

/** How a failed Git request is told: its words, and the card that tells them. */
interface GitFailureNotice {
	readonly buttons: readonly GitFailureButton[];
	readonly message: string;
	readonly severity: 'error' | 'info' | 'warning';
}

const OPEN_GIT_LOG: readonly GitFailureButton[] = ['open-git-log'];
const SHOW_CHANGES: readonly GitFailureButton[] = ['show-changes'];
const BOTH: readonly GitFailureButton[] = ['open-git-log', 'show-changes'];
const NO_BUTTONS: readonly GitFailureButton[] = [];

/** Git names the remote that refused the credentials in this line of its error output. */
const AUTHENTICATION_FAILED = /Authentication failed for '(.*)'/iu;

/**
 * What a failed Git request tells the person, as VS Code's Git command center tells it: why the
 * machine could not run it, which Git's log says nothing of; VS Code's own words for the failures it
 * explains, such as a rejected push, merge conflicts or a missing identity; and otherwise Git's first
 * line of error output without its `error: ` prefix.
 */
export function gitFailureNotice(intl: IntlShape, error: FileError): GitFailureNotice {
	const notice = (
		message: MessageDescriptor,
		card: Partial<Omit<GitFailureNotice, 'message'>> = {},
		values?: Record<string, string>,
	): GitFailureNotice => ({
		buttons: OPEN_GIT_LOG,
		message: intl.formatMessage(message, values),
		severity: 'error',
		...card,
	});
	switch (error.code) {
		case 'denied':
		case 'permission-denied':
			return notice(sourceControlMessages.errorPermissionDenied, { buttons: NO_BUTTONS });
		case 'remote-disconnected':
			return notice(sourceControlMessages.errorDisconnected, { buttons: NO_BUTTONS });
		case 'timeout':
			return notice(sourceControlMessages.errorTimeout);
		case 'unavailable':
			return notice(sourceControlMessages.errorUnavailable, { buttons: NO_BUTTONS });
		default:
			break;
	}
	switch (error.gitErrorCode) {
		case 'authentication-failed': {
			const remote = AUTHENTICATION_FAILED.exec(error.detail ?? '')?.[1];
			return remote === undefined
				? notice(sourceControlMessages.errorAuthenticationFailedPlain)
				: notice(sourceControlMessages.errorAuthenticationFailed, {}, { remote });
		}
		case 'cherry-pick-conflict': {
			const { errorCherryPickConflict } = sourceControlMessages;
			return notice(errorCherryPickConflict, { buttons: BOTH, severity: 'warning' });
		}
		case 'cherry-pick-empty': {
			const { errorCherryPickEmpty } = sourceControlMessages;
			return notice(errorCherryPickEmpty, { buttons: NO_BUTTONS, severity: 'info' });
		}
		case 'conflict': {
			const { errorConflict } = sourceControlMessages;
			return notice(errorConflict, { buttons: SHOW_CHANGES, severity: 'warning' });
		}
		case 'dirty-work-tree':
			return notice(sourceControlMessages.errorDirtyWorkTree);
		case 'empty-commit-message': {
			const { errorEmptyCommitMessage } = sourceControlMessages;
			return notice(errorEmptyCommitMessage, { buttons: NO_BUTTONS, severity: 'info' });
		}
		case 'no-user-email-configured':
		case 'no-user-name-configured':
			return notice(sourceControlMessages.errorNoUserConfigured);
		case 'push-rejected':
			return notice(sourceControlMessages.errorPushRejected);
		case 'stash-conflict': {
			const { errorStashConflict } = sourceControlMessages;
			return notice(errorStashConflict, { buttons: SHOW_CHANGES, severity: 'warning' });
		}
		default:
			break;
	}
	const hint = (error.detail ?? '')
		.replace(/^error: /imu, '')
		.replace(/^> husky.*$/imu, '')
		.split(/[\r\n]/u)
		.find((line) => line !== '');
	return hint === undefined
		? notice(sourceControlMessages.errorGeneric)
		: notice(sourceControlMessages.errorGit, {}, { hint });
}
