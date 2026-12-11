import type { ActionExecutionContext, ActionResult, ActionScope } from '@orchbee/actions';
import {
	fileExplorerMessages,
	fileTimelineMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type { FileOverlayOpenFile } from '../../file-overlay';
import {
	fileRequestId,
	filePathKey,
	filePathName,
	filePathParent,
	isFilePathWithin,
	readFileSnapshot,
	type DesktopLocalFileHost,
	type FileError,
	type FilePathRules,
	type FileResource,
	type FileWorkspaceSession,
	type LocalHistoryEntry,
} from '../../file-session';
import type { TimelineOpenInput } from '../types/timeline';
import type {
	LocalHistoryNotifications,
	LocalHistoryPickEntry,
	LocalHistoryQuestions,
	LocalHistoryQuickInput,
	LocalHistoryTabs,
} from '../types/local-history-ports';
import { openLocalHistoryContents, openLocalHistoryFileDiff } from './local-history-openings';
import {
	localHistoryDate,
	localHistoryEntryLabel,
	localHistoryFileName,
	type LocalHistoryVersion,
} from './local-history-titles';

export interface LocalHistoryCommandsOptions {
	/** The window's messages, in its locale as it is when a command runs. */
	readonly intl: () => IntlShape;
	/** This computer's file manager; null where the entries are not on a disk it shows. */
	readonly localFileHost: () => DesktopLocalFileHost | null;
	readonly notifications: LocalHistoryNotifications;
	readonly openFile: FileOverlayOpenFile;
	readonly questions: LocalHistoryQuestions;
	readonly quickInput: LocalHistoryQuickInput;
	/** A Workspace's recently opened files, the latest first. */
	readonly recentFiles: (workspaceId: string) => readonly FileResource[];
	/** Where the commands open what they show. */
	readonly scope: ActionScope;
	readonly tabs: LocalHistoryTabs;
}

/** Entries of one file. */
export interface LocalHistoryEntries {
	readonly entries: readonly Pick<LocalHistoryEntry, 'id' | 'timestamp'>[];
	readonly resource: FileResource;
}

/** The entries one request deletes at most. */
const DELETE_BATCH = 50;

const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

function failed({ code }: FileError): ActionResult<void> {
	return code === 'cancelled' ? CANCELLED : { failure: { code }, kind: 'failed' };
}

/** Why a restore failed. VS Code quotes the file system's error; the backend sends a code. */
function restoreFailureReason({ code }: FileError): MessageDescriptor {
	switch (code) {
		case 'busy':
			return fileExplorerMessages.mutationFailureBusy;
		case 'denied':
		case 'permission-denied':
			return fileExplorerMessages.readFailurePermissionDenied;
		case 'disk-full':
			return fileExplorerMessages.mutationFailureDiskFull;
		case 'not-found':
			return fileExplorerMessages.readFailureNotFound;
		case 'read-only':
			return fileExplorerMessages.mutationFailureReadOnly;
		case 'remote-disconnected':
			return fileExplorerMessages.readFailureDisconnected;
		case 'timeout':
			return fileExplorerMessages.readFailureTimeout;
		default:
			return fileExplorerMessages.readFailureFailed;
	}
}

/** The folder of a file as VS Code's labels give it, from the root; a file outside it keeps its path. */
function folderLabel(path: string, root: string | null, rules: FilePathRules): string {
	const folder = filePathParent(path, rules) ?? '';
	if (root === null || !isFilePathWithin(folder, root, rules)) return folder;
	return folder.slice(root.length).replace(/^[\\/]+/u, '');
}

/**
 * VS Code's commands on local history entries that do more than open them: Restore Contents and
 * Delete, which ask first, Rename, Reveal in File Explorer, Select for Compare, and Find Entry to
 * Restore. The window has one, which its timeline and its overlay's Restore Contents button share.
 */
export class LocalHistoryCommands {
	/** Each session's entry chosen with Select for Compare, which VS Code's window keeps one of. */
	readonly #compared = new WeakMap<FileWorkspaceSession, LocalHistoryVersion>();
	readonly #options: LocalHistoryCommandsOptions;

	constructor(options: LocalHistoryCommandsOptions) {
		this.#options = options;
	}

	/** This computer's file manager, which shows an entry's copy; null where it cannot. */
	get localFileHost(): DesktopLocalFileHost | null {
		return this.#options.localFileHost();
	}

	/** The entry Compare with Selected compares with; null before Select for Compare. */
	selectedForCompare(session: FileWorkspaceSession): LocalHistoryVersion | null {
		return this.#compared.get(session) ?? null;
	}

	selectForCompare(session: FileWorkspaceSession, version: LocalHistoryVersion): void {
		this.#compared.set(session, version);
	}

	/**
	 * Restore Contents: writes an entry's contents over its file once the person agrees, shows them in
	 * place of what the file's tabs hold, and opens the file in place of the entry.
	 */
	async restore(
		session: FileWorkspaceSession,
		{ entry, resource }: { readonly entry: string; readonly resource: FileResource },
		context: ActionExecutionContext,
	): Promise<ActionResult<void>> {
		const { notifications, questions, tabs } = this.#options;
		const { terminal, workspaceId } = session;
		const intl = this.#options.intl();
		const name = localHistoryFileName(resource);
		const answer = await questions.ask(
			{
				answers: [intl.formatMessage(fileTimelineMessages.questionRestoreConfirm)],
				cancel: intl.formatMessage(fileTimelineMessages.questionCancel),
				detail: intl.formatMessage(fileTimelineMessages.questionRestoreDetail),
				message: intl.formatMessage(fileTimelineMessages.questionRestore, { name }),
			},
			context.signal,
		);
		if (answer === null) return CANCELLED;
		context.markCommitted();
		const result = await session.history.restore(
			{ entry, path: resource.path, requestId: fileRequestId() },
			context.signal,
		);
		if (result.kind === 'error') {
			if (result.error.code === 'cancelled') return CANCELLED;
			const reason = intl.formatMessage(restoreFailureReason(result.error));
			void notifications.notify({
				message: intl.formatMessage(fileTimelineMessages.restoreFailed, { name, reason }),
				severity: 'error',
			});
			return UNCHANGED;
		}
		await tabs.reload(workspaceId, session.machine, resource);
		await this.#open({ focus: true, preview: true, resource, terminal, workspaceId });
		tabs.closeEntries(workspaceId, resource, [entry]);
		return COMPLETED;
	}

	/** Delete: deletes entries of a file once the person agrees, and closes the tabs that show them. */
	async delete(
		session: FileWorkspaceSession,
		{ entries, resource }: LocalHistoryEntries,
		context: ActionExecutionContext,
	): Promise<ActionResult<void>> {
		const [first] = entries;
		if (first === undefined) return UNCHANGED;
		const { questions, tabs } = this.#options;
		const intl = this.#options.intl();
		const answer = await questions.ask(
			{
				answers: [intl.formatMessage(fileTimelineMessages.questionDelete)],
				cancel: intl.formatMessage(fileTimelineMessages.questionCancel),
				detail: intl.formatMessage(fileTimelineMessages.questionDeleteDetail),
				message:
					entries.length === 1
						? intl.formatMessage(fileTimelineMessages.questionDeleteEntry, {
								date: localHistoryDate(intl, first),
								name: localHistoryFileName(resource),
							})
						: intl.formatMessage(fileTimelineMessages.questionDeleteEntries, {
								count: entries.length,
							}),
			},
			context.signal,
		);
		if (answer === null) return CANCELLED;
		context.markCommitted();
		const deleted: string[] = [];
		let outcome = COMPLETED;
		while (outcome === COMPLETED && deleted.length < entries.length) {
			const batch = entries
				.slice(deleted.length, deleted.length + DELETE_BATCH)
				.map(({ id }) => id);
			const result = await session.history.delete(
				{ entries: batch, path: resource.path, requestId: fileRequestId() },
				context.signal,
			);
			if (result.kind === 'ok') deleted.push(...batch);
			else outcome = failed(result.error);
		}
		if (deleted.length > 0) tabs.closeEntries(session.workspaceId, resource, deleted);
		return outcome;
	}

	/** Rename: names an entry. One that fails leaves the entry as it was, as VS Code's does. */
	async rename(
		session: FileWorkspaceSession,
		{ entry, resource }: { readonly entry: string; readonly resource: FileResource },
		label: string,
	): Promise<void> {
		await session.history.rename(
			{ entry, label, path: resource.path, requestId: fileRequestId() },
			new AbortController().signal,
		);
	}

	/** Reveal in File Explorer: shows the copy that keeps an entry's contents. */
	async reveal(
		session: FileWorkspaceSession,
		{ entry, resource }: { readonly entry: string; readonly resource: FileResource },
		context: ActionExecutionContext,
	): Promise<ActionResult<void>> {
		const host = this.#options.localFileHost();
		if (host === null) return UNCHANGED;
		const result = await session.history.locate({ entry, path: resource.path }, context.signal);
		if (result.kind === 'error') return failed(result.error);
		context.markCommitted();
		host.reveal(result.value);
		return COMPLETED;
	}

	/**
	 * Find Entry to Restore: asks for a file that has entries, the recently opened first, then for one
	 * of its entries, which opens beside the file; chosen in the background, one opens behind the pick.
	 */
	async findEntry(
		session: FileWorkspaceSession,
		context: ActionExecutionContext,
	): Promise<ActionResult<void>> {
		const { quickInput } = this.#options;
		const { signal } = context;
		const intl = this.#options.intl();
		const file = await quickInput.pick<FileResource>({
			entries: [],
			load: (loading) => this.#files(session, loading),
			matchOnDescription: true,
			placeholder: intl.formatMessage(fileTimelineMessages.findEntryFile),
			signal,
		});
		if (file.kind === 'cancelled') return CANCELLED;
		const resource = file.value;
		const open = async (entry: LocalHistoryEntry, focus: boolean): Promise<ActionResult<void>> =>
			this.#open(await this.#entryOpening(session, { entry, resource }, focus, signal));
		const entry = await quickInput.pick<LocalHistoryEntry>({
			entries: [],
			load: (loading) => this.#entries(session, resource, loading),
			matchOnDescription: true,
			onAcceptInBackground: (value) => void open(value, false),
			placeholder: intl.formatMessage(fileTimelineMessages.findEntryEntry),
			signal,
		});
		if (entry.kind === 'cancelled') return CANCELLED;
		context.markCommitted();
		return open(entry.value, true);
	}

	#open(input: TimelineOpenInput): Promise<ActionResult<void>> {
		return this.#options.openFile(input, { scope: this.#options.scope, source: 'programmatic' })
			.completion;
	}

	/** An entry beside its file, or alone where the file is gone. */
	async #entryOpening(
		{ terminal, tree, workspaceId }: FileWorkspaceSession,
		version: LocalHistoryVersion,
		focus: boolean,
		signal: AbortSignal,
	): Promise<TimelineOpenInput> {
		const stat = await tree.stat([version.resource.path], signal);
		const exists = stat.kind === 'ok' && stat.value[0]?.kind === 'entry';
		const opening = exists ? openLocalHistoryFileDiff : openLocalHistoryContents;
		return opening(this.#options.intl(), version, { focus, preview: true, terminal, workspaceId });
	}

	/** The files that have entries, the recently opened first and the others by path. */
	async #files(
		session: FileWorkspaceSession,
		signal: AbortSignal,
	): Promise<readonly LocalHistoryPickEntry<FileResource>[]> {
		const [snapshot, result] = await Promise.all([
			readFileSnapshot(session, signal),
			session.history.files(signal),
		]);
		if (snapshot === null || result.kind === 'error') return [];
		const { root, rules } = snapshot;
		const rootPath = root.state === 'none' ? null : root.path;
		const files = new Map(
			[...result.value].sort().map((path) => [filePathKey(path, rules), path] as const),
		);
		const recent = this.#options.recentFiles(session.workspaceId).map(({ key }) => key);
		return [...new Set([...recent, ...files.keys()])].flatMap((key) => {
			const path = files.get(key);
			if (path === undefined) return [];
			const name = filePathName(path, rules);
			return [
				{
					description: folderLabel(path, rootPath, rules),
					icon: { kind: 'file', name, path },
					id: key,
					kind: 'item',
					label: name,
					value: { key, path },
				} as const,
			];
		});
	}

	/** A file's entries, the newest first. */
	async #entries(
		session: FileWorkspaceSession,
		resource: FileResource,
		signal: AbortSignal,
	): Promise<readonly LocalHistoryPickEntry<LocalHistoryEntry>[]> {
		const result = await session.history.list(resource.path, signal);
		if (result.kind === 'error') return [];
		const intl = this.#options.intl();
		return [...result.value].reverse().map((entry) => ({
			description: localHistoryDate(intl, entry),
			icon: { kind: 'product', name: 'circle-outline' },
			id: entry.id,
			kind: 'item',
			label: localHistoryEntryLabel(intl, entry),
			value: entry,
		}));
	}
}
