import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionInvocation,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	fileTabFile,
	fileTabId,
	splitFileTabPath,
	unsavedListedTabs,
	type FileOverlayChanges,
	type FileOverlayOpenFile,
	type FileTab,
	type FileTabContentPort,
	type FileTabContents,
} from '../../file-overlay';
import {
	NO_FILE_TERMINAL,
	type DesktopLocalFileHost,
	type FileContentVersion,
	type FileRecordStorage,
	type FileResult,
	type FileSessionHold,
	type FileSessionRegistry,
} from '../../file-session';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import { actedFileTabs, namedFileTab } from './file-overlay-tab-targets';
import type { SaveConflictHelpStorage } from './save-conflict-help-storage';
import {
	copySaveTargetOf,
	fileSaveTargetOf,
	leftFileSaveTargetOf,
	type WorkbenchFileSaveTarget,
	type WorkbenchSaveAsSource,
} from './file-save-targets';
import { pickSaveAsPath } from './pickSaveAsPath';
import { rewriteThroughSession } from './rewriteThroughSession';
import { readDotFilesHidden, writeDotFilesHidden } from './save-as-dot-files-storage';
import { saveFileAs, type FileSaveAsContext, type FileSaveAsRequest } from './saveFileAs';
import { serialAsks } from './serialAsks';
import { untitledSavePath } from './untitledSavePath';
import type { WorkbenchWorkspaceTabs } from './useWorkbenchFileOverlay';
import type { WorkbenchShowIn } from './useWorkbenchShowIn';
import { WorkbenchFileSaves } from './WorkbenchFileSaves';

/** What the saves give the overlay and the Workbench. */
interface WorkbenchFileSavesView {
	/** The saves and reverts the overlay's save question asks of the shown Workspace's tabs. */
	readonly content: FileTabContentPort;
	/**
	 * Saves a file tab's text as Save does, a failure shown as its card, and answers the version it
	 * wrote; null where nothing was written.
	 */
	readonly saveText: (
		target: WorkbenchFileSaveTarget,
	) => Promise<FileResult<FileContentVersion | null>>;
	/** Saves any Workspace's files, saying on a card why one failed, as a quit's question asks. */
	readonly saves: WorkbenchFileSaves;
}

interface UseWorkbenchFileSavesOptions {
	readonly actionScope: ActionScope;
	/**
	 * Whether the Workspaces' files show as contents of their Panels, where a file saved from the
	 * overlay's own row then becomes a content, as every file does there.
	 */
	readonly areas: boolean;
	/** Source Control's changes in the shown Workspace; null until the File Bar serves them. */
	readonly changes: FileOverlayChanges | null;
	/** The content behind the shown Workspace's tabs; null while no overlay shows them. */
	readonly contents: FileTabContents | null;
	/** The content behind any Workspace's tabs, a gone one's too; null without any. */
	readonly contentsOf: (workspaceId: string) => FileTabContents | null;
	/** Whether the window lists a Workspace no longer, while tabs of it still hold unsaved edits. */
	readonly isGone: (workspaceId: string) => boolean;
	/** Desktop's ways into this computer, whose Save As dialog chooses a file of a local Worker. */
	readonly localFileHost: DesktopLocalFileHost | null;
	/** The machine that holds a Workspace's files now, or held a gone one's last. */
	readonly machineOf: (workspaceId: string) => string;
	/** Takes a file's tabs along as a Save As renames it. */
	readonly moved: FileSaveAsContext['moved'];
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	/** Opens a file or a diff in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** Where Save As's picker asks for a file of any machine but this computer. */
	readonly quickInput: WorkbenchQuickInputSessions;
	/** Where each Workspace's choice of what Save As's picker lists stays; undefined without any. */
	readonly recordStorage: FileRecordStorage | undefined;
	/** The Client's file sessions, which write the file a Save As chose; null without a file backend. */
	readonly sessions: FileSessionRegistry | null;
	/** Shows the Workspace whose file a card's button acts on. */
	readonly showIn: WorkbenchShowIn;
	/** Where Don't Show Again on the save conflict's help stays. */
	readonly storage: SaveConflictHelpStorage | undefined;
	/** The overlay's, which its title buttons offer the conflict's Actions through. */
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	readonly workspaceId: string | null;
	/** The window's Workspaces. */
	readonly workspaceIds: ReadonlySet<string>;
	/** Applies events to a Workspace's tabs, the files its Panels show among them. */
	readonly workspaceTabs: (workspaceId: string) => Pick<WorkbenchWorkspaceTabs, 'dispatch'>;
}

/** The overlay's saves and reverts, and the save a replace in a tab's text makes. */
// VS Code's File category, as its File: Save names it.
const FILE_CATEGORY = { id: 'file', title: fileOverlayMessages.categoryFile };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };
const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
/** The tab is gone, or the overlay that showed it is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * Shows the new file's tab whose Save As asks where to save, as VS Code opens the editor before its
 * dialog, and answers whether it is still open.
 */
function showTab({ store }: FileTabContents, tabId: string): boolean {
	const { activeId, tabs } = store.state.getState().tabs;
	if (!tabs.some((tab) => tab.id === tabId)) return false;
	if (activeId !== tabId) store.dispatch({ id: tabId, type: 'tab-activated' });
	return true;
}

/**
 * VS Code's Save, Save without Formatting, Save As, Save All, Revert File and Compare with Saved for
 * the shown Workspace's overlay, the two actions of the diff that resolves a save conflict, and the
 * saves and reverts the save question asks for.
 * Save takes the active tab, or the tab named, and writes even without unsaved edits, as VS Code's
 * does; a diff saves the file it shows on its right, and the one on its left with it once that holds
 * unsaved edits. A list of changes saves and reverts the files it lists that hold unsaved edits.
 * Save As saves the tab's own file, or a diff's right one, as a file the person chooses, or copies the
 * image a tab previews there, starting at the file itself: in Desktop's dialog for a file of this
 * computer, as VS Code does for a local file, and in the picker of VS Code's simple dialog for any other
 * machine's and on the Web. Save All writes every tab with unsaved edits. Nothing saves on its own:
 * Desktop's VS Code leaves auto save off.
 * A new file's tab has no file until Save As writes one, so its Save, a close's or a quit's among
 * them, runs Save As, one at a time, starting at the name VS Code suggests; the saved file then takes
 * the tab's place, except as a close saves it. Reverting a new file closes its tab, as VS Code does,
 * and it has no saved file to compare with. A new search editor saves as a new file does, and goes on
 * as the file's.
 */
export function useWorkbenchFileSaves({
	actionScope,
	areas,
	changes,
	contents,
	contentsOf,
	isGone,
	localFileHost,
	machineOf,
	moved,
	notifications,
	openFile,
	quickInput,
	recordStorage,
	sessions,
	showIn,
	storage,
	typedRuntime,
	workspaceId,
	workspaceIds,
	workspaceTabs,
}: UseWorkbenchFileSavesOptions): WorkbenchFileSavesView {
	const intl = useOrchbeeIntl();
	/**
	 * The file session that asks for a source's file and writes it, by its Workspace and terminal. On
	 * another machine than the Workspace's it is that of the terminal its tab reads through, open or
	 * not, since any other would write the same path elsewhere. On the Workspace's machine it is that of
	 * the terminal its tab was opened through while that is open, and otherwise the Workspace's own; or,
	 * once the Workspace is gone, that of another Workspace of the Session whose files are on the same
	 * machine, since a gone Workspace admits no file any more; without one, its own, which the Server
	 * refuses.
	 */
	const servingOf = useMemoizedFn(
		({
			machine: on,
			terminal,
			workspaceId: id,
		}: WorkbenchSaveAsSource): {
			readonly terminal: string | null;
			readonly workspaceId: string;
		} => {
			if (on !== undefined) return { terminal: terminal ?? NO_FILE_TERMINAL, workspaceId: id };
			if (terminal !== undefined && sessions?.has(terminal) === true) {
				return { terminal, workspaceId: id };
			}
			if (!isGone(id)) return { terminal: null, workspaceId: id };
			const machine = machineOf(id);
			const serves = (other: string): boolean => machineOf(other) === machine;
			if (workspaceId !== null && serves(workspaceId)) return { terminal: null, workspaceId };
			return { terminal: null, workspaceId: [...workspaceIds].find(serves) ?? id };
		},
	);
	const holdServing = useMemoizedFn((source: WorkbenchSaveAsSource): FileSessionHold => {
		if (sessions === null) throw new Error('A file was saved without file sessions.');
		const serving = servingOf(source);
		return sessions.hold(serving.workspaceId, serving.terminal);
	});
	/**
	 * The file on disk beside its text in Orchbee, opened pinned with the keys, as VS Code opens the
	 * diffs of its save conflict and of Compare with Saved.
	 */
	const openDiskDiff = useMemoizedFn(
		(
			target: WorkbenchFileSaveTarget,
			purpose: 'conflict' | 'saved',
			invocation: ActionInvocation,
		): Promise<ActionResult<void>> => {
			const { resource } = target;
			const title = intl.formatMessage(
				purpose === 'conflict'
					? fileOverlayMessages.saveConflictTitle
					: fileOverlayMessages.compareWithSavedTitle,
				{ name: splitFileTabPath(resource.path).name },
			);
			return openFile(
				{
					change: {
						kind: 'change',
						left: { kind: 'disk', purpose, resource },
						right: { kind: 'file', resource },
						title,
					},
					focus: true,
					preview: false,
					workspaceId: target.workspaceId,
				},
				invocation,
			).completion;
		},
	);
	const compare = useMemoizedFn((target: WorkbenchFileSaveTarget) => {
		showIn(target.workspaceId, () => {
			void openDiskDiff(target, 'conflict', { scope: actionScope, source: 'button' });
		});
	});
	const format = useMemoizedFn(
		(descriptor: Parameters<typeof intl.formatMessage>[0], values: { readonly name: string }) =>
			intl.formatMessage(descriptor, values),
	);
	const formatLabel = useMemoizedFn((descriptor: Parameters<typeof intl.formatMessage>[0]) =>
		intl.formatMessage(descriptor),
	);
	const notify = useMemoizedFn((request: Parameters<WorkbenchNotificationQueue['notify']>[0]) =>
		notifications.notify(request),
	);
	/** A card's Save As, of a tab that shows the file, as VS Code's runs on the file's editor. */
	const saveShownAs = useMemoizedFn((target: WorkbenchFileSaveTarget) => {
		if (contents === null || target.workspaceId !== workspaceId) return;
		const shows = contents.store.state
			.getState()
			.tabs.tabs.filter(
				(each) =>
					each.input.kind !== 'search-file' &&
					each.machine === target.machine &&
					fileTabFile(each.input)?.resource.key === target.resource.key,
			);
		const tab = shows.find((each) => each.input.kind === 'file') ?? shows[0];
		const tabId = target.searchFile?.tabId ?? tab?.id;
		if (tabId === undefined) return;
		void typedRuntime.execute(
			WORKBENCH_ACTION_IDS.saveFileOverlayTabAs,
			{ tabId, workspaceId },
			{ scope: actionScope, source: 'button' },
		).completion;
	});
	/**
	 * Where to save as: Desktop's dialog for a file of this computer, as VS Code's for a local file,
	 * and the picker of its simple dialog for any other machine's and on the Web.
	 */
	const chooseSaveAs = useMemoizedFn(
		async (
			registry: FileSessionRegistry,
			source: WorkbenchSaveAsSource,
			signal: AbortSignal,
		): Promise<FileResult<string | null>> => {
			const { terminal, workspaceId: serving } = servingOf(source);
			const hold = registry.hold(serving, terminal);
			try {
				let { path } = source.resource;
				const { document } = source;
				const suggests = source.searchFile ?? source.untitled;
				if (suggests !== undefined) {
					const { contents: shown } = suggests;
					const { tabs } = shown.store.state.getState();
					const newFile = tabs.tabs.find(
						({ id, input }) => id === source.resource.key && input.kind === 'untitled',
					);
					const suggested = await untitledSavePath(
						hold.session,
						tabs,
						{
							name: source.searchFile?.fileName ?? path,
							suggest: (name) =>
								newFile === undefined || document === null
									? name
									: (shown.getDocuments()?.suggestFileName(document, name) ?? name),
							words: newFile?.words,
						},
						signal,
					);
					if (suggested.kind === 'error') return suggested;
					path = suggested.value;
				}
				if (localFileHost !== null && !hold.session.remote) {
					return { kind: 'ok', value: await localFileHost.saveAs(path) };
				}
				return await pickSaveAsPath(
					{
						dotFilesHidden: readDotFilesHidden(recordStorage, serving),
						onDotFilesHidden: (hidden) => writeDotFilesHidden(recordStorage, serving, hidden),
						path,
						quickInput,
						session: hold.session,
						text: { format, formatLabel },
					},
					signal,
				);
			} finally {
				hold.release();
			}
		},
	);
	/**
	 * The tab that shows a file just saved as takes the keys, where the open overlay shows it. Beside
	 * Panels, the file becomes a content where files open, or shows the content of it already open.
	 */
	const showSaved: FileSaveAsContext['showSaved'] = useMemoizedFn((savedIn, saved) => {
		if (savedIn !== workspaceId || contents === null) return;
		if (!areas && contents.store.state.getState().mode.kind !== 'open') return;
		const editor = saved.kind === 'search-file' ? 'search-editor' : undefined;
		void openFile(
			{ editor, focus: true, preview: false, resource: saved.resource, workspaceId },
			{ scope: actionScope, source: 'programmatic' },
		).completion;
	});
	const saveAsContext = useMemoizedFn(
		(): FileSaveAsContext => ({ hold: holdServing, isGone, moved, saves, showSaved }),
	);
	/** A card's Save As of a file whose Workspace is gone, which no tab shows. */
	const saveGoneAs = useMemoizedFn(async (target: WorkbenchFileSaveTarget): Promise<void> => {
		const from = contentsOf(target.workspaceId);
		if (from === null || sessions === null) return;
		const { signal } = new AbortController();
		const chosen = await chooseSaveAs(sessions, target, signal);
		if (chosen.kind === 'error') {
			saves.saveAsFailed(target, target.resource.path, chosen.error.code, () => {
				void saveGoneAs(target);
			});
		} else if (chosen.value !== null) {
			const request = {
				contents: from,
				path: chosen.value,
				source: target,
				tabId: target.searchFile?.tabId ?? target.resource.key,
			};
			await saveFileAs(saveAsContext(), request, signal);
		}
	});
	const saveAs = useMemoizedFn((target: WorkbenchFileSaveTarget) => {
		if (isGone(target.workspaceId)) void saveGoneAs(target);
		else showIn(target.workspaceId, () => saveShownAs(target));
	});
	/** The new files' Save As, which ask one after another, as VS Code asks each in turn. */
	const [askUntitled] = React.useState(serialAsks);
	/**
	 * Saves a new file's text as the file the person chooses, as VS Code's Save of an untitled file
	 * runs Save As; `closing` leaves the tab to its close. Answers whether it saved.
	 */
	const saveUntitled = useMemoizedFn(
		(target: WorkbenchFileSaveTarget, closing: boolean): Promise<boolean> =>
			askUntitled(async () => {
				const { untitled } = target;
				// Nothing is left to save of a tab that closed while another new file's Save As asked.
				if (untitled === undefined || sessions === null) return false;
				if (!showTab(untitled.contents, untitled.tabId)) return false;
				const signal = new AbortController().signal;
				const chosen = await chooseSaveAs(sessions, target, signal);
				if (chosen.kind === 'error') {
					// The card's Retry asks again, and the saved file then takes the tab's place.
					saves.saveAsFailed(target, target.resource.path, chosen.error.code, () => {
						void saveUntitled(target, false);
					});
					return false;
				}
				if (chosen.value === null) return false;
				const request: FileSaveAsRequest = {
					...untitled,
					closing,
					path: chosen.value,
					source: target,
				};
				return saveFileAs(saveAsContext(), request, signal);
			}),
	);
	const discard = useMemoizedFn((target: WorkbenchFileSaveTarget) => {
		contentsOf(target.workspaceId)?.discard(target.document);
	});
	const rewrite = useMemoizedFn((target: WorkbenchFileSaveTarget) =>
		isGone(target.workspaceId)
			? rewriteThroughSession(target.resource.path, () => {
					const { workspaceId: id } = servingOf(target);
					return id === target.workspaceId || sessions === null ? null : sessions.hold(id);
				})
			: undefined,
	);
	const isTargetGone = useMemoizedFn((target: WorkbenchFileSaveTarget) =>
		isGone(target.workspaceId),
	);
	const [saves] = React.useState(
		() =>
			new WorkbenchFileSaves({
				compare,
				discard,
				format,
				formatLabel,
				isGone: isTargetGone,
				notify,
				rewrite,
				saveAs,
				saveUntitled: (target) => saveUntitled(target, false),
				storage,
			}),
	);
	React.useEffect(() => () => saves.dispose(), [saves]);

	const targetOf = useMemoizedFn((tab: FileTab | undefined): WorkbenchFileSaveTarget | null =>
		tab === undefined || contents === null || workspaceId === null
			? null
			: fileSaveTargetOf(contents, tab, workspaceId),
	);
	/** What Save As of a tab saves: its text, or a copy of the file it previews without its text. */
	const saveAsSourceOf = useMemoizedFn((tab: FileTab | undefined): WorkbenchSaveAsSource | null => {
		if (tab === undefined || contents === null || workspaceId === null) return null;
		const copied = copySaveTargetOf(contents, tab, workspaceId);
		if (copied === null) return targetOf(tab);
		return sessions?.capabilities.has('files-edit') === true ? copied : null;
	});
	const leftTargetOf = useMemoizedFn((tab: FileTab): WorkbenchFileSaveTarget | null =>
		contents === null || workspaceId === null
			? null
			: leftFileSaveTargetOf(contents, tab, workspaceId),
	);
	/** The files a list of changes shows that hold unsaved edits; none for any other tab. */
	const listedTargetsOf = useMemoizedFn((tab: FileTab): readonly WorkbenchFileSaveTarget[] => {
		const tabs = contents?.store.state.getState().tabs.tabs ?? [];
		const unsaved = unsavedListedTabs(tab.input, tabs, changes);
		return [...unsaved.values()].flatMap((each) => targetOf(each) ?? []);
	});
	/** Saves the tabs and answers those that failed; `closing` leaves new files' tabs to their close. */
	const saveTabs = useMemoizedFn(
		async (tabs: readonly FileTab[], closing: boolean): Promise<readonly string[]> => {
			// A file's own tab and the diffs of it save the one text they share once.
			const saving = new Map<WorkbenchFileSaveTarget['document'], Promise<boolean>>();
			const failed: string[] = [];
			await Promise.all(
				tabs.map(async (tab) => {
					const target = targetOf(tab);
					if (target === null) return;
					const { document } = target;
					const saved =
						saving.get(document) ??
						(target.untitled === undefined
							? saves.save(target, {})
							: saveUntitled(target, closing));
					saving.set(document, saved);
					if (!(await saved)) failed.push(tab.id);
				}),
			);
			return failed;
		},
	);
	const save = useMemoizedFn((tabs: readonly FileTab[]) => saveTabs(tabs, true));
	const revert = useMemoizedFn((tabs: readonly FileTab[]) => {
		for (const tab of tabs) {
			const target = targetOf(tab);
			if (target === null) contents?.revertClosed(tab);
			else void saves.revert(target);
		}
	});

	React.useEffect(() => {
		if (contents === null || workspaceId === null) return undefined;
		const { state } = contents.store;
		const tabs = (): readonly FileTab[] => state.getState().tabs.tabs;
		const namedTab = (input: WorkbenchFileOverlayTabInput): FileTab | undefined =>
			namedFileTab(state.getState().tabs, workspaceId, input);
		/** The diff that resolves a save conflict, and the file it compares. */
		const conflictOf = (
			diff: FileTab | undefined,
		): { readonly diff: FileTab; readonly target: WorkbenchFileSaveTarget } | null => {
			const left = diff?.input.kind === 'change' ? diff.input.left : null;
			if (diff === undefined || left?.kind !== 'disk' || left.purpose !== 'conflict') return null;
			const target = targetOf(diff);
			return target === null ? null : { diff, target };
		};
		/** The file a tab saves, which has a saved file to compare with unless it is a new file's. */
		const savedFileOf = (input: WorkbenchFileOverlayTabInput): WorkbenchFileSaveTarget | null => {
			const target = targetOf(namedTab(input));
			return target?.untitled === undefined ? target : null;
		};
		const invocation: ActionInvocation = { scope: actionScope, source: 'programmatic' };
		/** Closes the diff once its conflict is resolved and shows the file with the keys, as VS Code does. */
		const resolved = (diff: FileTab, target: WorkbenchFileSaveTarget): void => {
			saves.conflictResolved();
			void openFile(
				{
					editor: 'text-editor',
					focus: true,
					preview: false,
					resource: target.resource,
					workspaceId,
				},
				invocation,
			).completion;
			void typedRuntime.execute(
				WORKBENCH_ACTION_IDS.closeFileOverlayTab,
				{ tabId: diff.id, workspaceId },
				invocation,
			).completion;
		};
		/** Takes a tab's file back to what is saved, and says whether it did. */
		const canRevert = (tab: FileTab): boolean =>
			targetOf(tab) !== null || listedTargetsOf(tab).length > 0;
		const revertTab = async (tab: FileTab): Promise<boolean> => {
			const target = targetOf(tab);
			if (target === null) {
				const listed = await Promise.all(listedTargetsOf(tab).map((each) => saves.revert(each)));
				return listed.includes(true);
			}
			if (!(await saves.revert(target))) return false;
			// A new file has nothing to go back to, so VS Code closes its editor, and a comparison goes
			// with it; a new search editor only empties.
			const reverted = tab.input.kind === 'change' ? tab.input.right : tab.input;
			if (reverted.kind === 'untitled') {
				void typedRuntime.execute(
					WORKBENCH_ACTION_IDS.closeFileOverlayTab,
					{ tabId: fileTabId(reverted, undefined), workspaceId },
					invocation,
				).completion;
			}
			return true;
		};
		const tabExecution = {
			concurrency: 'parallel',
			concurrencyKey: (input: WorkbenchFileOverlayTabInput) =>
				input === undefined ? `${workspaceId}:active` : `${input.workspaceId}:${input.tabId}`,
			mode: 'foreground',
		} as const;
		/** Save, and Save without Formatting, which saves alike since the overlay formats nothing. */
		const saveAction = (
			id:
				| typeof WORKBENCH_ACTION_IDS.saveFileOverlayTab
				| typeof WORKBENCH_ACTION_IDS.saveFileOverlayTabWithoutFormatting,
			title: ActionMessageDescriptor,
		) =>
			typedRuntime.register(
				actionScope,
				defineAction({
					category: FILE_CATEGORY,
					execution: tabExecution,
					// Offered while a tab shows, so its keys never reach the page, which would save itself.
					getAvailability: (_context, input) => (namedTab(input) === undefined ? HIDDEN : ENABLED),
					handler: {
						execute: async (context, input) => {
							const named = namedTab(input);
							if (named === undefined) return SCOPE_CHANGED;
							// A key saves the active tab alone, and a menu those selected with its own as well.
							const saving =
								input === undefined
									? [named]
									: actedFileTabs(state.getState().tabs, workspaceId, input);
							const targets = new Map<
								WorkbenchFileSaveTarget['document'],
								{ readonly fromConflict: boolean; readonly target: WorkbenchFileSaveTarget }
							>();
							for (const tab of saving) {
								const fromConflict = conflictOf(tab) !== null;
								for (const target of [targetOf(tab), leftTargetOf(tab), ...listedTargetsOf(tab)]) {
									if (target !== null) targets.set(target.document, { fromConflict, target });
								}
							}
							if (targets.size === 0) return UNCHANGED;
							context.markCommitted();
							// A failure says so on its card.
							const saved = await Promise.all(
								[...targets.values()].map(({ fromConflict, target }) =>
									saves.save(target, { force: true }, fromConflict),
								),
							);
							return saved.includes(true) ? COMPLETED : UNCHANGED;
						},
					},
					id,
					input: workbenchFileOverlayTabInput,
					title,
				}),
			);
		const registrations = [
			// VS Code parity: workbench.action.files.save.
			saveAction(WORKBENCH_ACTION_IDS.saveFileOverlayTab, fileOverlayMessages.save),
			// VS Code parity: workbench.action.files.saveWithoutFormatting.
			saveAction(
				WORKBENCH_ACTION_IDS.saveFileOverlayTabWithoutFormatting,
				fileOverlayMessages.saveWithoutFormatting,
			),
			typedRuntime.register(
				actionScope,
				defineAction({
					category: FILE_CATEGORY,
					execution: tabExecution,
					getAvailability: (_context, input) =>
						sessions === null || saveAsSourceOf(namedTab(input)) === null ? HIDDEN : ENABLED,
					handler: {
						execute: async (context, input) => {
							const tab = namedTab(input);
							const source = saveAsSourceOf(tab);
							if (tab === undefined || source === null || sessions === null) return SCOPE_CHANGED;
							// VS Code opens the editor before its dialog.
							workspaceTabs(workspaceId).dispatch({ id: tab.id, type: 'tab-activated' });
							const chosen = await chooseSaveAs(sessions, source, context.signal);
							if (chosen.kind === 'error') {
								// The picker could not open; its card's Retry asks again.
								saves.saveAsFailed(source, source.resource.path, chosen.error.code, () => {
									void typedRuntime.execute(
										WORKBENCH_ACTION_IDS.saveFileOverlayTabAs,
										{ tabId: tab.id, workspaceId },
										invocation,
									).completion;
								});
								return UNCHANGED;
							}
							const path = chosen.value;
							if (path === null || context.signal.aborted) return CANCELLED;
							context.markCommitted();
							const request = { contents, path, source, tabId: tab.id };
							const saved = await saveFileAs(saveAsContext(), request, context.signal);
							return saved ? COMPLETED : UNCHANGED;
						},
					},
					// VS Code parity: workbench.action.files.saveAs.
					id: WORKBENCH_ACTION_IDS.saveFileOverlayTabAs,
					input: workbenchFileOverlayTabInput,
					title: fileOverlayMessages.saveAs,
				}),
			),
			typedRuntime.register(
				actionScope,
				defineAction({
					category: FILE_CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => `${workspaceId}:row`,
						mode: 'foreground',
					},
					getAvailability: () => (tabs().length === 0 ? HIDDEN : ENABLED),
					handler: {
						execute: async (context) => {
							const unsaved = tabs().filter((tab) => tab.unsaved);
							if (unsaved.length === 0) return UNCHANGED;
							context.markCommitted();
							const failed = await saveTabs(unsaved, false);
							return failed.length < unsaved.length ? COMPLETED : UNCHANGED;
						},
					},
					// VS Code parity: workbench.action.files.saveAll.
					id: WORKBENCH_ACTION_IDS.saveAllFileOverlayTabs,
					input: noActionInput,
					title: fileOverlayMessages.saveAll,
				}),
			),
			typedRuntime.register(
				actionScope,
				defineAction({
					category: FILE_CATEGORY,
					execution: tabExecution,
					getAvailability: (_context, input) => {
						const tab = namedTab(input);
						return tab === undefined || !canRevert(tab) ? HIDDEN : ENABLED;
					},
					handler: {
						execute: async (context, input) => {
							const named = namedTab(input);
							if (named === undefined || !canRevert(named)) return SCOPE_CHANGED;
							// VS Code reverts the rows selected in Open Editors together, except new files.
							const reverting =
								input?.others === undefined
									? [named]
									: actedFileTabs(state.getState().tabs, workspaceId, input).filter(
											(tab) => targetOf(tab)?.untitled === undefined,
										);
							context.markCommitted();
							const reverted = await Promise.all(reverting.map(revertTab));
							return reverted.includes(true) ? COMPLETED : UNCHANGED;
						},
					},
					// VS Code parity: workbench.action.files.revert.
					id: WORKBENCH_ACTION_IDS.revertFileOverlayTab,
					input: workbenchFileOverlayTabInput,
					title: fileOverlayMessages.revertFile,
				}),
			),
			typedRuntime.register(
				actionScope,
				defineAction({
					category: FILE_CATEGORY,
					execution: tabExecution,
					getAvailability: (_context, input) => (savedFileOf(input) === null ? HIDDEN : ENABLED),
					handler: {
						execute: (context, input) => {
							const target = savedFileOf(input);
							if (target === null) return SCOPE_CHANGED;
							context.markCommitted();
							return openDiskDiff(target, 'saved', {
								scope: context.scope,
								source: context.source,
							});
						},
					},
					// VS Code parity: workbench.files.action.compareWithSaved.
					id: WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSaved,
					input: workbenchFileOverlayTabInput,
					title: fileOverlayMessages.compareWithSaved,
				}),
			),
			typedRuntime.register(
				actionScope,
				defineAction({
					category: FILE_CATEGORY,
					execution: tabExecution,
					getAvailability: (_context, input) =>
						conflictOf(namedTab(input)) === null ? HIDDEN : ENABLED,
					handler: {
						execute: async (context, input) => {
							const conflict = conflictOf(namedTab(input));
							if (conflict === null) return SCOPE_CHANGED;
							context.markCommitted();
							const { diff, target } = conflict;
							if (!(await saves.save(target, { force: true, overwrite: true }))) return UNCHANGED;
							resolved(diff, target);
							return COMPLETED;
						},
					},
					// VS Code parity: workbench.files.action.acceptLocalChanges.
					id: WORKBENCH_ACTION_IDS.acceptFileOverlayLocalChanges,
					input: workbenchFileOverlayTabInput,
					title: fileOverlayMessages.acceptLocalChanges,
				}),
			),
			typedRuntime.register(
				actionScope,
				defineAction({
					category: FILE_CATEGORY,
					execution: tabExecution,
					getAvailability: (_context, input) =>
						conflictOf(namedTab(input)) === null ? HIDDEN : ENABLED,
					handler: {
						execute: async (context, input) => {
							const conflict = conflictOf(namedTab(input));
							if (conflict === null) return SCOPE_CHANGED;
							context.markCommitted();
							const { diff, target } = conflict;
							if (!(await saves.revert(target))) return UNCHANGED;
							resolved(diff, target);
							return COMPLETED;
						},
					},
					// VS Code parity: workbench.files.action.revertLocalChanges.
					id: WORKBENCH_ACTION_IDS.revertFileOverlayLocalChanges,
					input: workbenchFileOverlayTabInput,
					title: fileOverlayMessages.revertLocalChanges,
				}),
			),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [
		actionScope,
		chooseSaveAs,
		contents,
		leftTargetOf,
		listedTargetsOf,
		openDiskDiff,
		openFile,
		saveAsContext,
		saveAsSourceOf,
		saveTabs,
		saves,
		sessions,
		targetOf,
		typedRuntime,
		workspaceId,
		workspaceTabs,
	]);

	const saveText = useMemoizedFn(
		async (target: WorkbenchFileSaveTarget): Promise<FileResult<FileContentVersion | null>> => {
			const outcome = await saves.write(target, {});
			switch (outcome.kind) {
				case 'failed':
					return { error: outcome.error, kind: 'error' };
				case 'saved':
					return { kind: 'ok', value: outcome.version };
				case 'skipped':
					return { kind: 'ok', value: null };
			}
		},
	);
	return React.useMemo<WorkbenchFileSavesView>(
		() => ({ content: { revert, save }, saveText, saves }),
		[revert, save, saveText, saves],
	);
}
