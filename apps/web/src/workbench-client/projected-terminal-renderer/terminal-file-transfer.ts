import { projectedTerminalMessages } from '@orchbee/i18n';
import { formatDroppedPaths } from '@orchbee/terminal/dropped-paths';

import type {
	ProjectedTerminalFileTransfer,
	ProjectedTerminalPasteFileMediaType,
} from '../terminal-projection';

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
	const stored = await storedFiles(transfer, files, status);
	return stored === null ? null : formatDroppedPaths(stored.paths, stored.pathStyle);
}

const PASTE_EVENT_IMAGE_TYPES: ReadonlySet<string> = new Set<ProjectedTerminalPasteFileMediaType>([
	'image/gif',
	'image/jpeg',
	'image/png',
	'image/webp',
]);

/**
 * Offers an image pasted alone to a terminal's program that turned on kitty paste events: stores
 * it on the terminal's machine and hands it to the program, which reads it itself. Settles `false`
 * when nothing reached the program and the paste is to go as it would without paste events: more
 * than one image, a type the event cannot carry, or a program that stopped taking them. A transfer
 * that fails says so and settles `true`, so the image is not sent again.
 */
export async function offerTransferredImage(
	transfer: (files: readonly File[]) => Promise<ProjectedTerminalFileTransfer>,
	pasteFile: (path: string, mediaType: ProjectedTerminalPasteFileMediaType) => Promise<boolean>,
	images: readonly File[],
	status: TerminalFileTransferStatus,
): Promise<boolean> {
	const [image] = images;
	const mediaType = image?.type.toLowerCase();
	if (image === undefined || images.length !== 1 || !isPasteEventImageType(mediaType)) {
		return false;
	}
	const stored = await storedFiles(transfer, [image], status);
	const [path] = stored?.paths ?? [];
	return path === undefined || (await pasteFile(path, mediaType));
}

function isPasteEventImageType(
	type: string | undefined,
): type is ProjectedTerminalPasteFileMediaType {
	return type !== undefined && PASTE_EVENT_IMAGE_TYPES.has(type);
}

/** Where `files` were stored, or null once the status says why they were not. */
async function storedFiles(
	transfer: (files: readonly File[]) => Promise<ProjectedTerminalFileTransfer>,
	files: readonly File[],
	status: TerminalFileTransferStatus,
): Promise<Extract<ProjectedTerminalFileTransfer, { readonly kind: 'stored' }> | null> {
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
	if (result.kind === 'stored') return result;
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
