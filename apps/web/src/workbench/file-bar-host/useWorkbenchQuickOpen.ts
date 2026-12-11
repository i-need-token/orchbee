import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	fileOverlayMessages,
	fileSearchMessages,
	useOrchbeeIntl,
	workbenchMessages,
} from '@orchbee/i18n';
import { normalizePermittedExternalTerminalUrl } from '@orchbee/terminal';
import * as React from 'react';

import { FILE_OVERLAY_ACTION_IDS, fileTabFile } from '../../file-overlay';
import {
	FileQuickOpen,
	foundFileToOpen,
	type FileQuickOpenChoice,
	type FileQuickOpenPrefix,
	type FileSearchOpenTexts,
	type TextSearchPlace,
} from '../../file-search';
import type { FileRecordStorage, FileResource, FileSessionRegistry } from '../../file-session';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchSearchGoToLine } from '../types/workbench-search';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import {
	formatWorkbenchShortcut,
	type WorkbenchScopedShortcutBinding,
	type WorkbenchShortcutBindings,
} from '../utils/workbench-shortcuts';
import { openFileLink } from './openFileLink';
import { WorkbenchSearchFiles } from './WorkbenchSearchFiles';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { workbenchQuickNavigateKeys } from './workbenchQuickNavigateKeys';

interface WorkbenchQuickOpen {
	/** The files a Workspace's overlay showed, the most recent first. */
	readonly recentFiles: (workspaceId: string) => readonly FileResource[];
	/** Search's Files for the shown Workspace; null without one, or without file sessions. */
	readonly searchFiles: WorkbenchSearchFiles | null;
	/** Go to Line of the shown overlay's text editor, which Search's leading `:` hands its text to. */
	readonly searchGoToLine: WorkbenchSearchGoToLine;
}

interface UseWorkbenchQuickOpenOptions {
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'openFile' | 'typedRuntime' | 'workspaceTabs'
	>;
	/** Shows the Search view with a text's results, at a place in them or at the search box. */
	readonly findText: (pattern: string, at: TextSearchPlace | null) => void;
	/** The window's cards, which say that a link did not open. */
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	/** Opens an address in the person's browser; undefined where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** The text a Workspace's open tabs hold, unsaved edits included. */
	readonly openTexts: (workspaceId: string) => FileSearchOpenTexts;
	readonly quickInput: WorkbenchQuickInputSessions;
	/** Where each Workspace's history of opened files persists. */
	readonly recordStorage: FileRecordStorage | undefined;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly scopedShortcutBindings: readonly WorkbenchScopedShortcutBinding[];
	/** Opens Search at Files, which Go to File does where Search offers them; null for Quick Open. */
	readonly searchFilesFromGoToFile: (() => void) | null;
	readonly sessions: FileSessionRegistry | null;
	readonly shortcutBindings: WorkbenchShortcutBindings;
	/** The keys bound to an Action; undefined for none. */
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	readonly workspaceId: string | null;
	readonly workspaceIds: ReadonlySet<string>;
}

const NAVIGATION_CATEGORY = {
	id: 'navigation',
	title: workbenchMessages.actionCategoryNavigation,
};

const NO_FILES: readonly FileResource[] = [];

const COMPLETED: ActionResult<void> = { kind: 'completed' };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
/** Quick Open closed before the key that moves through it ran. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

const QUICK_OPEN_NAVIGATIONS = [
	{
		direction: 'next',
		// VS Code parity: workbench.action.quickOpenNavigateNextInFilePicker.
		id: WORKBENCH_ACTION_IDS.navigateNextInQuickOpen,
		title: fileOverlayMessages.navigateNextInQuickOpen,
	},
	{
		direction: 'previous',
		// VS Code parity: workbench.action.quickOpenNavigatePreviousInFilePicker.
		id: WORKBENCH_ACTION_IDS.navigatePreviousInQuickOpen,
		title: fileOverlayMessages.navigatePreviousInQuickOpen,
	},
] as const;

/**
 * VS Code's Go to File for the shown Workspace: Search at Files where the window offers them, and
 * elsewhere Quick Open in the quick input, which opens the chosen file in the overlay or the link
 * typed, or goes on in the Search view, and its navigate keys. A link that is no `file:` address
 * opens under the rules of a terminal's links. Each file the shown overlay's active tab shows joins
 * the Workspace's history, as VS Code's editor history follows its active editor. The Actions exist
 * while the window has file sessions.
 */
export function useWorkbenchQuickOpen({
	actionRuntime,
	actionScope,
	fileOverlay,
	findText,
	notifications,
	openExternal,
	openTexts,
	quickInput,
	recordStorage,
	reportActionOutcome,
	scopedShortcutBindings,
	searchFilesFromGoToFile,
	sessions,
	shortcutBindings,
	shortcutLabelForAction,
	shortcutPlatform,
	workspaceId,
	workspaceIds,
}: UseWorkbenchQuickOpenOptions): WorkbenchQuickOpen {
	const intl = useOrchbeeIntl();
	const { openFile, typedRuntime, workspaceTabs } = fileOverlay;
	// A typed `>` opens Action search, whose list the keys then type into.
	const searchActions = useMemoizedFn(() => {
		const invocation = { scope: actionScope, source: 'keyboard' } as const;
		reportActionOutcome(invocation.source, () =>
			actionRuntime.execute(WORKBENCH_ACTION_IDS.openSearch, { filter: 'actions' }, invocation),
		);
	});
	// A typed `:` goes to a line of the shown overlay's text editor, as VS Code's goes to one of the
	// active editor.
	const goToLineInvocation = { scope: actionScope, source: 'programmatic' } as const;
	const canGoToLine = useMemoizedFn(
		() =>
			actionRuntime.resolveAction(FILE_OVERLAY_ACTION_IDS.goToLine, undefined, goToLineInvocation)
				?.availability.kind === 'enabled',
	);
	const goToLine = useMemoizedFn((value: string) => {
		reportActionOutcome(goToLineInvocation.source, () =>
			actionRuntime.execute(FILE_OVERLAY_ACTION_IDS.goToLine, { value }, goToLineInvocation),
		);
	});
	const activeInput = useMemoizedFn((id: string) => {
		const { tabs } = workspaceTabs(id).store.state.getState();
		return tabs.tabs.find((tab) => tab.id === tabs.activeId)?.input;
	});
	const activePath = useMemoizedFn((id: string) => {
		const input = activeInput(id);
		if (input?.kind === 'untitled') return input.name;
		return input === undefined ? null : (fileTabFile(input)?.resource.path ?? null);
	});
	// The file the overlay's active tab shows, which Search's Recent leaves out.
	const currentFile = useMemoizedFn((id: string): FileResource | null => {
		const input = activeInput(id);
		return input === undefined ? null : (fileTabFile(input)?.resource ?? null);
	});
	const keysOf = useMemoizedFn((prefix: FileQuickOpenPrefix): string | undefined => {
		switch (prefix) {
			case '':
				return shortcutLabelForAction(WORKBENCH_ACTION_IDS.goToFile);
			case ':':
				return shortcutLabelForAction(FILE_OVERLAY_ACTION_IDS.goToLine);
			case '>': {
				const keys = formatWorkbenchShortcut('actionsSearch', shortcutPlatform, shortcutBindings);
				return keys === null || keys === '' ? undefined : keys;
			}
			case '%':
			case '::':
				return undefined;
		}
	});
	// Of the files of the Workspace's machine, which Quick Open lists.
	const unsaved = useMemoizedFn((id: string, resource: FileResource) =>
		workspaceTabs(id)
			.store.state.getState()
			.tabs.tabs.some(
				(tab) =>
					tab.unsaved &&
					tab.machine === undefined &&
					fileTabFile(tab.input)?.resource.key === resource.key,
			),
	);
	const quickOpen = React.useMemo(
		() =>
			sessions === null
				? null
				: new FileQuickOpen({
						activePath,
						canGoToLine,
						goToLine,
						keysOf,
						openTexts,
						picker: quickInput,
						searchActions,
						sessions,
						storage: recordStorage,
						unsaved,
					}),
		[
			activePath,
			canGoToLine,
			goToLine,
			keysOf,
			openTexts,
			quickInput,
			recordStorage,
			searchActions,
			sessions,
			unsaved,
		],
	);
	React.useEffect(() => () => quickOpen?.dispose(), [quickOpen]);
	React.useEffect(() => {
		quickOpen?.retain(workspaceIds);
	}, [quickOpen, workspaceIds]);
	// The shown overlay's active file joins the history as it shows, a diff aside, as VS Code's
	// history leaves out side-by-side editors.
	React.useEffect(() => {
		if (quickOpen === null || workspaceId === null) return undefined;
		const { state } = workspaceTabs(workspaceId).store;
		const recordActive = (): void => {
			const { tabs } = state.getState();
			const active = tabs.tabs.find((tab) => tab.id === tabs.activeId);
			// Quick Open opens the files of the Workspace's machine, where alone their paths name them.
			if (active?.machine !== undefined) return;
			const input = active?.input;
			if (input?.kind === 'file' || input?.kind === 'search-file') {
				quickOpen.record(workspaceId, input.resource);
			}
		};
		recordActive();
		return state.subscribe(recordActive);
	}, [quickOpen, workspaceId, workspaceTabs]);
	// VS Code's Quick Open opens a pinned editor, and focuses it unless it opened in the background.
	const openChosenFile = (
		choice: Extract<FileQuickOpenChoice, { readonly kind: 'file' }>,
		focus: boolean,
	) =>
		openFile(
			{
				...foundFileToOpen(choice.resource),
				focus,
				grant: choice.granted ? 'quick-open' : undefined,
				preview: false,
				selection: choice.range ?? undefined,
				workspaceId: choice.workspaceId,
			},
			{ scope: actionScope, source: 'programmatic' },
		);
	const openAddress = (typed: string): boolean => {
		const address = normalizePermittedExternalTerminalUrl(typed);
		if (address === null || openExternal === undefined) return false;
		openExternal(address);
		return true;
	};
	const openLink = async (
		{ link, workspaceId: shownId }: Extract<FileQuickOpenChoice, { readonly kind: 'link' }>,
		focus: boolean,
		signal: AbortSignal,
	): Promise<ActionResult<void>> => {
		let opened = false;
		if (link.kind === 'address') {
			opened = openAddress(link.address);
		} else if (sessions !== null) {
			const context = {
				actionScope,
				focus,
				openFile,
				preview: false,
				sessions,
				source: 'programmatic',
				terminal: null,
				workspaceId: shownId,
			} as const;
			opened = await openFileLink(context, link, signal);
		}
		if (!opened && !signal.aborted) {
			void notifications.notify({
				message: intl.formatMessage(fileSearchMessages.quickOpenLinkNotOpened),
				severity: 'warning',
			});
		}
		return COMPLETED;
	};
	const openChoice = useMemoizedFn((choice: FileQuickOpenChoice, signal: AbortSignal) => {
		switch (choice.kind) {
			case 'file':
				return openChosenFile(choice, true).completion;
			case 'link':
				return openLink(choice, true, signal);
			case 'search-view':
				findText(choice.pattern, choice.at);
				return COMPLETED;
		}
	});
	const openInBackground = useMemoizedFn((choice: FileQuickOpenChoice, signal: AbortSignal) => {
		switch (choice.kind) {
			case 'file':
				reportActionOutcome('programmatic', () => openChosenFile(choice, false));
				break;
			case 'link':
				void openLink(choice, false, signal);
				break;
			case 'search-view':
				findText(choice.pattern, choice.at);
				break;
		}
	});
	const quickNavigateKeys = useMemoizedFn((actionId: string) =>
		workbenchQuickNavigateKeys(scopedShortcutBindings, actionId, shortcutPlatform),
	);
	React.useEffect(() => {
		if (quickOpen === null || workspaceId === null) return undefined;
		// Aborts once the Actions go, as when another Workspace shows, so a Quick Open still open ends.
		const registered = new AbortController();
		const registrations = [
			typedRuntime.register(
				actionScope,
				defineAction({
					category: NAVIGATION_CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => `${workspaceId}:quick-open`,
						mode: 'foreground',
					},
					getAvailability: () => ENABLED,
					handler: {
						execute: async (context) => {
							if (searchFilesFromGoToFile !== null) {
								searchFilesFromGoToFile();
								context.markCommitted();
								return COMPLETED;
							}
							const signal = AbortSignal.any([context.signal, registered.signal]);
							const choice = await quickOpen.show(
								workspaceId,
								intl,
								(asked) => openInBackground(asked, signal),
								signal,
							);
							if (choice === null) return { kind: 'cancelled' };
							context.markCommitted();
							return openChoice(choice, signal);
						},
					},
					// VS Code parity: workbench.action.quickOpen.
					id: WORKBENCH_ACTION_IDS.goToFile,
					input: noActionInput,
					title: fileSearchMessages.goToFile,
				}),
			),
			...QUICK_OPEN_NAVIGATIONS.map(({ direction, id, title }) =>
				typedRuntime.register(
					actionScope,
					defineAction({
						category: NAVIGATION_CATEGORY,
						execution: {
							concurrency: 'parallel',
							concurrencyKey: () => `${workspaceId}:quick-open`,
							mode: 'foreground',
						},
						// Offered only while Quick Open shows, so that Action search never lists them.
						getAvailability: () => (quickOpen.showing() ? ENABLED : HIDDEN),
						handler: {
							execute: (context) => {
								// In its other sessions VS Code's keys go to the files session and to its commands.
								const text = quickOpen.textForFiles();
								const moved =
									text === null
										? quickInput.navigate(direction, quickNavigateKeys(id))
										: quickInput.fill(direction === 'next' ? text : '>');
								if (!moved) return SCOPE_CHANGED;
								context.markCommitted();
								return COMPLETED;
							},
						},
						id,
						input: noActionInput,
						title,
					}),
				),
			),
		];
		return () => {
			registered.abort();
			for (const registration of registrations) registration.dispose();
		};
	}, [
		actionScope,
		intl,
		openChoice,
		openInBackground,
		quickInput,
		quickNavigateKeys,
		quickOpen,
		searchFilesFromGoToFile,
		typedRuntime,
		workspaceId,
	]);
	const recentFiles = useMemoizedFn((id: string) => quickOpen?.recent(id) ?? NO_FILES);
	const searchFiles = React.useMemo(
		() =>
			quickOpen === null || workspaceId === null
				? null
				: new WorkbenchSearchFiles({
						currentFile: () => currentFile(workspaceId),
						label: intl.formatMessage(workbenchMessages.searchProviderFiles),
						locale: intl.locale,
						quickOpen,
						runtime: actionRuntime,
						scope: actionScope,
						workspaceId,
					}),
		[actionRuntime, actionScope, currentFile, intl, quickOpen, workspaceId],
	);
	const searchGoToLine = React.useMemo(
		() => ({ available: canGoToLine, open: goToLine }),
		[canGoToLine, goToLine],
	);
	return { recentFiles, searchFiles, searchGoToLine };
}
