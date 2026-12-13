import { desktopTrayMessages, type IntlShape } from '@orchbee/i18n';
import { dialog, type BrowserWindow, type MessageBoxOptions } from 'electron';

import type {
	DesktopQuitAllCounts,
	DesktopQuitAllFailure,
	DesktopQuitAllFailureReason,
} from './desktop-background-lifecycle';

const FAILURE_MESSAGES = {
	busy: desktopTrayMessages.quitAllFailureBusy,
	'not-sent': desktopTrayMessages.quitAllFailureNotSent,
	refused: desktopTrayMessages.quitAllFailureRefused,
	'stop-failed': desktopTrayMessages.quitAllFailureStopFailed,
	unconfirmed: desktopTrayMessages.quitAllFailureUnconfirmed,
	unmanaged: desktopTrayMessages.quitAllFailureUnmanaged,
} as const satisfies Readonly<Record<DesktopQuitAllFailureReason, unknown>>;

/**
 * Asks, in a native dialog that needs no window, whether to stop every Session and quit, counting
 * the terminals that stop and the Agents working in them. Cancel has the focus and answers Esc.
 * Resolves whether the person confirmed.
 */
export function confirmDesktopQuitAll(
	intl: IntlShape,
	applicationName: string,
	counts: DesktopQuitAllCounts,
): Promise<boolean> {
	return dialog
		.showMessageBox({
			buttons: [
				intl.formatMessage(desktopTrayMessages.quitAllCancel),
				intl.formatMessage(desktopTrayMessages.quitAllConfirm),
			],
			cancelId: 0,
			defaultId: 0,
			detail: intl.formatMessage(desktopTrayMessages.quitAllDetail, { ...counts }),
			message: intl.formatMessage(desktopTrayMessages.quitAllTitle),
			noLink: true,
			title: applicationName,
			type: 'warning',
		})
		.then(
			({ response }) => response === 1,
			() => false,
		);
}

/**
 * Reports over `window` which Sessions Quit All left running and why, one line each, by its label
 * where the stop named more than one; resolves once it is dismissed.
 */
export async function reportDesktopQuitAllFailure(
	intl: IntlShape,
	applicationName: string,
	window: BrowserWindow | undefined,
	failures: readonly DesktopQuitAllFailure[],
): Promise<void> {
	const lines = failures.map(({ reason, session }) => {
		const sentence = intl.formatMessage(FAILURE_MESSAGES[reason]);
		return session === null
			? sentence
			: intl.formatMessage(desktopTrayMessages.quitAllFailureSession, {
					reason: sentence,
					session,
				});
	});
	const options: MessageBoxOptions = {
		buttons: [intl.formatMessage(desktopTrayMessages.quitAllFailureClose)],
		detail: lines.join('\n'),
		message: intl.formatMessage(
			failures.some(({ session }) => session !== null)
				? desktopTrayMessages.quitAllFailureSessionsTitle
				: desktopTrayMessages.quitAllFailureTitle,
		),
		noLink: true,
		title: applicationName,
		type: 'warning',
	};
	await (
		window === undefined ? dialog.showMessageBox(options) : dialog.showMessageBox(window, options)
	).catch(() => undefined);
}
