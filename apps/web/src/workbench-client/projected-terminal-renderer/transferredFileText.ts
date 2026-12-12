import { projectedTerminalMessages } from '@orchbee/i18n';
import { formatDroppedPaths } from '@orchbee/terminal/dropped-paths';

import type { ProjectedTerminalFileTransfer } from '../terminal-projection';

/** A transfer that has not settled by then shows that it is still on its way. */
const SLOW_TRANSFER_MILLISECONDS = 1_000;

type FailureMessage = (typeof projectedTerminalMessages)[keyof typeof projectedTerminalMessages];

/** What the terminal's status shows of a transfer: nothing while it is quick. */
export interface TerminalFileTransferStatus {
	showSending(): void;
	/** Takes back what `showSending` showed. */
	hideSending(): void;
	/** Says why nothing was typed. */
	showFailure(message: FailureMessage): void;
}

/**
 * The text a paste or drop of files types into a terminal on another machine once they are there:
 * where the copies were stored, quoted for that machine's shell, or null when they did not all
 * arrive, so that a partial list is never typed.
 */
export async function transferredFileText(
	transfer: (files: readonly File[]) => Promise<ProjectedTerminalFileTransfer>,
	files: readonly File[],
	status: TerminalFileTransferStatus,
): Promise<string | null> {
	let slow = false;
	const timer = setTimeout(() => {
		slow = true;
		status.showSending();
	}, SLOW_TRANSFER_MILLISECONDS);
	let result: ProjectedTerminalFileTransfer;
	try {
		result = await transfer(files);
	} catch {
		result = { kind: 'failed', reason: 'unavailable' };
	} finally {
		clearTimeout(timer);
		if (slow) status.hideSending();
	}
	if (result.kind === 'stored') return formatDroppedPaths(result.paths, result.pathStyle);
	status.showFailure(failureMessage(result.reason));
	return null;
}

function failureMessage(
	reason: Extract<ProjectedTerminalFileTransfer, { readonly kind: 'failed' }>['reason'],
): FailureMessage {
	switch (reason) {
		case 'no-space':
			return projectedTerminalMessages.pasteSendNoSpace;
		case 'too-large':
			return projectedTerminalMessages.pasteSendTooLarge;
		case 'unreadable':
			return projectedTerminalMessages.pasteSendUnreadable;
		case 'unavailable':
			return projectedTerminalMessages.pasteSendFailed;
	}
}
