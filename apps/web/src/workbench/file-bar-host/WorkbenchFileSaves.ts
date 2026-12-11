import { fileOverlayMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { CodeEditorSaveOptions, CodeEditorSaveOutcome } from '../../code-editor';
import { splitFileTabPath } from '../../file-overlay';
import type { FileError } from '../../file-session';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchFileSaveTarget, WorkbenchSaveAsSource } from './file-save-targets';
import {
	readSaveConflictHelpHidden,
	writeSaveConflictHelpHidden,
	type SaveConflictHelpStorage,
} from './save-conflict-help-storage';

interface WorkbenchFileSavesOptions {
	/** Opens the diff of the file's content on disk and its text, as VS Code's Compare does. */
	readonly compare: (target: WorkbenchFileSaveTarget) => void;
	/** Gives up a file's edits with the tabs that hold them, where no overlay shows its Workspace. */
	readonly discard: (target: WorkbenchFileSaveTarget) => void;
	/** Formats a message in the Client's locale as it is when the card shows. */
	readonly format: (descriptor: MessageDescriptor, values: { readonly name: string }) => string;
	readonly formatLabel: (descriptor: MessageDescriptor) => string;
	/** Whether the file's Workspace is gone, whose overlay nothing shows any more. */
	readonly isGone: (target: WorkbenchFileSaveTarget) => boolean;
	readonly notify: WorkbenchNotificationQueue['notify'];
	/** How a save writes the file once its Workspace's own session cannot. */
	readonly rewrite: (target: WorkbenchFileSaveTarget) => CodeEditorSaveOptions['rewrite'];
	/** Saves the file's text as a file the person chooses, as VS Code's Save As does. */
	readonly saveAs: (target: WorkbenchFileSaveTarget) => void;
	/**
	 * Saves a new file's text as the file the person chooses, as VS Code's Save of an untitled file
	 * runs Save As, and answers whether it saved.
	 */
	readonly saveUntitled: (target: WorkbenchFileSaveTarget) => Promise<boolean>;
	/** Where Don't Show Again on the save conflict's help stays; without it the help always shows. */
	readonly storage: SaveConflictHelpStorage | undefined;
}

/** A button on a failed save's card, and what choosing it does. */
type SaveChoice = readonly [label: MessageDescriptor, choose: () => void];

function cardKey(target: WorkbenchSaveAsSource): string {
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
		case 'terminal-closed':
			return fileOverlayMessages.saveErrorTerminalClosed;
		default:
			return fileOverlayMessages.saveErrorFailed;
	}
}

/**
 * Saves and reverts files for the overlay's Actions and its save question, and says on a card why
 * one failed, one card per file, as VS Code's save error handler does. A file newer on disk offers
 * Compare and Overwrite; a read-only one offers Overwrite, which clears the attribute, Save As and
 * Revert; any other failure offers Retry, Save As and Revert; a Save As that failed to write its file
 * offers the Overwrite or Retry that writes it again. Orchbee never retries as an administrator. A
 * file's card goes once the file is saved or reverted again, or fails again; a cancelled save says
 * nothing, as the document it saved went with its tab.
 * Compare opens the diff with VS Code's card about the diff's title buttons, which a save from that
 * diff that meets the newer file again shows in place of the error, until Don't Show Again.
 * A file whose Workspace is gone has no overlay to compare in or to go back to its text on disk in, so
 * its card offers Save As in place of Compare, and Discard in place of Revert.
 */
export class WorkbenchFileSaves {
	/** By the Workspace and the file's key, the card about the file's failure. */
	private readonly cards = new Map<string, AbortController>();
	/** By the Workspace and the file's key, the help each conflict's diff opened with. */
	private readonly helps = new Map<string, AbortController>();
	private helpHidden: boolean;
	private readonly options: WorkbenchFileSavesOptions;
	/** The files whose last save failed because the connection to their machine was lost. */
	private readonly unreachable = new Set<string>();

	public constructor(options: WorkbenchFileSavesOptions) {
		this.options = options;
		this.helpHidden = readSaveConflictHelpHidden(options.storage);
	}

	/**
	 * Saves the file and answers whether it is saved; one with nothing to write is, and a new file
	 * asks where with Save As. `fromConflict` says the save came from the diff that resolves the
	 * file's save conflict.
	 */
	public async save(
		target: WorkbenchFileSaveTarget,
		options: CodeEditorSaveOptions,
		fromConflict = false,
	): Promise<boolean> {
		if (target.untitled !== undefined) return this.options.saveUntitled(target);
		return (await this.write(target, options, fromConflict)).kind !== 'failed';
	}

	/** Saves the file as `save` does, and answers how the save ended. */
	public async write(
		target: WorkbenchFileSaveTarget,
		options: CodeEditorSaveOptions,
		fromConflict = false,
	): Promise<CodeEditorSaveOutcome> {
		this.withdraw(target);
		const overwrite = target.searchFile !== undefined || options.overwrite;
		const rewrite = this.options.rewrite(target);
		const outcome = await target.document.save({ ...options, overwrite, rewrite });
		if (outcome.kind !== 'failed') return outcome;
		const { code } = outcome.error;
		this.noteFailure(target, code);
		if (fromConflict && code === 'content-newer') this.showConflictHelp(target);
		else if (code !== 'cancelled') this.saveFailed(target, code);
		return outcome;
	}

	/**
	 * Says on the saved file's card why its Save As failed to write the file at `path`, as VS Code's
	 * save error handler says of the new file: a read-only file offers Overwrite, which clears the
	 * attribute, and any other failure Retry, both of which write it again. A picker that could not
	 * open names the saved file itself, and its Retry asks again.
	 */
	public saveAsFailed(
		target: WorkbenchSaveAsSource,
		path: string,
		code: FileError['code'],
		write: (unlock: boolean) => void,
	): void {
		this.withdraw(target);
		if (code === 'cancelled') return;
		this.noteFailure(target, code);
		const choice: SaveChoice =
			code === 'read-only'
				? [fileOverlayMessages.saveErrorOverwrite, () => write(true)]
				: [fileOverlayMessages.saveErrorRetry, () => write(false)];
		this.show(target, saveFailure(code), [choice], splitFileTabPath(path).name);
	}

	/** Whether the file's last save failed because the connection to its machine was lost. */
	public isUnreachable(target: WorkbenchFileSaveTarget): boolean {
		return this.unreachable.has(cardKey(target));
	}

	/** Withdraws the help of every conflict's diff, as VS Code does once one conflict is resolved. */
	public conflictResolved(): void {
		for (const help of this.helps.values()) help.abort();
		this.helps.clear();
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

	/** Withdraws the cards about a Workspace's files, which went with its tabs or whose buttons did. */
	public forget(workspaceId: string): void {
		for (const cards of [this.cards, this.helps]) {
			for (const [key, card] of cards) {
				if (!key.startsWith(`${workspaceId}:`)) continue;
				cards.delete(key);
				card.abort();
			}
		}
		for (const key of this.unreachable) {
			if (key.startsWith(`${workspaceId}:`)) this.unreachable.delete(key);
		}
	}

	/** Withdraws every card, as the File Bar goes. */
	public dispose(): void {
		for (const card of this.cards.values()) card.abort();
		this.cards.clear();
		this.conflictResolved();
	}

	private compare(target: WorkbenchFileSaveTarget): void {
		this.options.compare(target);
		this.showConflictHelp(target);
	}

	private showConflictHelp(target: WorkbenchFileSaveTarget): void {
		if (this.helpHidden) return;
		const { formatLabel, notify } = this.options;
		const key = cardKey(target);
		this.helps.get(key)?.abort();
		const help = new AbortController();
		this.helps.set(key, help);
		void notify({
			buttons: [formatLabel(fileOverlayMessages.saveConflictHelpDontShowAgain)],
			message: formatLabel(fileOverlayMessages.saveConflictHelp),
			severity: 'info',
			signal: help.signal,
		}).then((outcome) => {
			if (this.helps.get(key) === help) this.helps.delete(key);
			if (outcome.kind !== 'chosen') return;
			this.helpHidden = true;
			writeSaveConflictHelpHidden(this.options.storage);
			this.conflictResolved();
		});
	}

	private saveFailed(target: WorkbenchFileSaveTarget, code: FileError['code']): void {
		const gone = this.options.isGone(target);
		const revert: SaveChoice = gone
			? [fileOverlayMessages.unsavedDiscard, () => this.options.discard(target)]
			: [fileOverlayMessages.saveErrorRevert, () => void this.revert(target)];
		const saveAs: SaveChoice = [
			fileOverlayMessages.saveErrorSaveAs,
			() => this.options.saveAs(target),
		];
		let choices: readonly SaveChoice[];
		if (code === 'content-newer') {
			const overwrite: SaveChoice = [
				fileOverlayMessages.saveErrorOverwrite,
				() => void this.save(target, { force: true, overwrite: true }),
			];
			choices = gone
				? [overwrite, saveAs, revert]
				: [[fileOverlayMessages.saveErrorCompare, () => this.compare(target)], overwrite];
		} else if (code === 'read-only') {
			choices = [
				[
					fileOverlayMessages.saveErrorOverwrite,
					() => void this.save(target, { force: true, unlock: true }),
				],
				saveAs,
				revert,
			];
		} else {
			choices = [
				[fileOverlayMessages.saveErrorRetry, () => void this.save(target, { force: true })],
				saveAs,
				revert,
			];
		}
		this.show(target, saveFailure(code), choices);
	}

	/** Shows the file's card, which names the file, or the file its Save As wrote. */
	private show(
		target: WorkbenchSaveAsSource,
		message: MessageDescriptor,
		choices: readonly SaveChoice[],
		name = splitFileTabPath(target.resource.path).name,
	): void {
		const { format, formatLabel, notify } = this.options;
		const key = cardKey(target);
		const card = new AbortController();
		this.cards.set(key, card);
		void notify({
			buttons: choices.map(([label]) => formatLabel(label)),
			message: format(message, { name }),
			severity: 'error',
			signal: card.signal,
		}).then((outcome) => {
			if (this.cards.get(key) === card) this.cards.delete(key);
			if (outcome.kind === 'chosen') choices[outcome.index]?.[1]();
		});
	}

	private noteFailure(target: WorkbenchSaveAsSource, code: FileError['code']): void {
		if (code === 'remote-disconnected') this.unreachable.add(cardKey(target));
	}

	private withdraw(target: WorkbenchSaveAsSource): void {
		const key = cardKey(target);
		this.cards.get(key)?.abort();
		this.cards.delete(key);
		this.unreachable.delete(key);
	}
}
