import { fileOverlayMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { CodeEditorSaveOptions } from '../../code-editor';
import { splitFileTabPath, type FileTabTextDocument } from '../../file-overlay';
import type { FileError, FileResource } from '../../file-session';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';

/** A file to save or revert: the text document that holds its edits, and the file. */
export interface WorkbenchFileSaveTarget {
	readonly document: FileTabTextDocument;
	readonly resource: FileResource;
	/** The Workspace whose overlay shows the file. */
	readonly workspaceId: string;
}

interface WorkbenchFileSavesOptions {
	/** Opens the diff of the file's content on disk and its text, as VS Code's Compare does. */
	readonly compare: (target: WorkbenchFileSaveTarget) => void;
	/** Formats a message in the Client's locale as it is when the card shows. */
	readonly format: (descriptor: MessageDescriptor, values: { readonly name: string }) => string;
	readonly formatLabel: (descriptor: MessageDescriptor) => string;
	readonly notify: WorkbenchNotificationQueue['notify'];
}

/** A button on a failed save's card, and what choosing it does. */
type SaveChoice = readonly [label: MessageDescriptor, choose: () => void];

function cardKey(target: WorkbenchFileSaveTarget): string {
	return `${target.workspaceId}:${target.resource.key}`;
}

/** What a failed save says, by its error: the common causes by name, and anything else plainly. */
function saveFailure(code: FileError['code']): MessageDescriptor {
	switch (code) {
		case 'busy':
			return fileOverlayMessages.saveErrorBusy;
		case 'content-newer':
			return fileOverlayMessages.saveErrorNewer;
		case 'disk-full':
			return fileOverlayMessages.saveErrorDiskFull;
		case 'permission-denied':
			return fileOverlayMessages.saveErrorPermission;
		case 'read-only':
			return fileOverlayMessages.saveErrorReadOnly;
		case 'remote-disconnected':
			return fileOverlayMessages.saveErrorDisconnected;
		default:
			return fileOverlayMessages.saveErrorFailed;
	}
}

/**
 * Saves and reverts files for the overlay's Actions and its save question, and says on a card why
 * one failed, one card per file, as VS Code's save error handler does. A file newer on disk offers
 * Compare and Overwrite; a read-only one offers Overwrite, which clears the attribute, and Revert;
 * any other failure offers Retry and Revert. VS Code's Save As waits for Orchbee's, and Orchbee
 * never retries as an administrator. A file's card goes once the file is saved or reverted again,
 * or fails again; a cancelled save says nothing, as the document it saved went with its tab.
 */
export class WorkbenchFileSaves {
	/** By the Workspace and the file's key, the card about the file's failure. */
	private readonly cards = new Map<string, AbortController>();
	private readonly options: WorkbenchFileSavesOptions;

	public constructor(options: WorkbenchFileSavesOptions) {
		this.options = options;
	}

	/** Saves the file and answers whether it is saved; one with nothing to write is. */
	public async save(
		target: WorkbenchFileSaveTarget,
		options: CodeEditorSaveOptions,
	): Promise<boolean> {
		this.withdraw(target);
		const outcome = await target.document.save(options);
		if (outcome.kind !== 'failed') return true;
		if (outcome.error.code !== 'cancelled') this.saveFailed(target, outcome.error.code);
		return false;
	}

	/** Reverts the file and answers whether it did; a failure says so on a card. */
	public async revert(target: WorkbenchFileSaveTarget): Promise<boolean> {
		this.withdraw(target);
		const result = await target.document.revert();
		if (result.kind === 'ok') return true;
		if (result.error.code !== 'cancelled') {
			this.show(target, fileOverlayMessages.revertErrorFailed, []);
		}
		return false;
	}

	/** Withdraws every card, as the File Bar goes. */
	public dispose(): void {
		for (const card of this.cards.values()) card.abort();
		this.cards.clear();
	}

	private saveFailed(target: WorkbenchFileSaveTarget, code: FileError['code']): void {
		const revert: SaveChoice = [
			fileOverlayMessages.saveErrorRevert,
			() => void this.revert(target),
		];
		let choices: readonly SaveChoice[];
		if (code === 'content-newer') {
			choices = [
				[fileOverlayMessages.saveErrorCompare, () => this.options.compare(target)],
				[
					fileOverlayMessages.saveErrorOverwrite,
					() => void this.save(target, { force: true, overwrite: true }),
				],
			];
		} else if (code === 'read-only') {
			choices = [
				[
					fileOverlayMessages.saveErrorOverwrite,
					() => void this.save(target, { force: true, unlock: true }),
				],
				revert,
			];
		} else {
			choices = [
				[fileOverlayMessages.saveErrorRetry, () => void this.save(target, { force: true })],
				revert,
			];
		}
		this.show(target, saveFailure(code), choices);
	}

	private show(
		target: WorkbenchFileSaveTarget,
		message: MessageDescriptor,
		choices: readonly SaveChoice[],
	): void {
		const { format, formatLabel, notify } = this.options;
		const key = cardKey(target);
		const card = new AbortController();
		this.cards.set(key, card);
		void notify({
			buttons: choices.map(([label]) => formatLabel(label)),
			message: format(message, { name: splitFileTabPath(target.resource.path).name }),
			severity: 'error',
			signal: card.signal,
		}).then((outcome) => {
			if (this.cards.get(key) === card) this.cards.delete(key);
			if (outcome.kind === 'chosen') choices[outcome.index]?.[1]();
		});
	}

	private withdraw(target: WorkbenchFileSaveTarget): void {
		const key = cardKey(target);
		this.cards.get(key)?.abort();
		this.cards.delete(key);
	}
}
