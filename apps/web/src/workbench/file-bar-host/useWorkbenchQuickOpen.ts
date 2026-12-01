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
import * as React from 'react';

import { FILE_OVERLAY_ACTION_IDS, fileTabFile } from '../../file-overlay';
import { FileQuickOpen, type FileQuickOpenChoice } from '../../file-search';
import type { FileRecordStorage, FileResource, FileSessionRegistry } from '../../file-session';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import type { WorkbenchScopedShortcutBinding } from '../utils/workbench-shortcuts';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { workbenchQuickNavigateKeys } from './workbenchQuickNavigateKeys';

interface WorkbenchQuickOpen {
	/** The files a Workspace's overlay showed, the most recent first. */
	readonly recentFiles: (workspaceId: string) => readonly FileResource[];
}

interface UseWorkbenchQuickOpenOptions {
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'openFile' | 'typedRuntime' | 'workspaceTabs'
	>;
	readonly quickInput: WorkbenchQuickInputSessions;
	/** Where each Workspace's history of opened files persists. */
	readonly recordStorage: FileRecordStorage | undefined;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly scopedShortcutBindings: readonly WorkbenchScopedShortcutBinding[];
	readonly sessions: FileSessionRegistry | null;
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	readonly workspaceId: string | null;
	readonly workspaceIds: ReadonlySet<string>;
}

const NAVIGATION_CATEGORY = {
	id: 'navigation',
	title: workbenchMessages.actionCategoryNavigation,
};

const NO_FILES: readonly FileResource[] = [];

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
 * VS Code's Go to File for the shown Workspace: Quick Open's files session in the quick input, which
 * opens the chosen file in the overlay, and its navigate keys. Each file the shown overlay's active
 * tab shows joins the Workspace's history, as VS Code's editor history follows its active editor.
 * The Actions exist while the window has file sessions.
 */
export function useWorkbenchQuickOpen({
	actionRuntime,
	actionScope,
	fileOverlay,
	quickInput,
	recordStorage,
	reportActionOutcome,
	scopedShortcutBindings,
	sessions,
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
	const goToLine = useMemoizedFn(() => {
		reportActionOutcome(goToLineInvocation.source, () =>
			actionRuntime.execute(FILE_OVERLAY_ACTION_IDS.goToLine, undefined, goToLineInvocation),
		);
	});
	const unsaved = useMemoizedFn((id: string, resource: FileResource) =>
		workspaceTabs(id)
			.store.state.getState()
			.tabs.tabs.some(
				(tab) => tab.unsaved && fileTabFile(tab.input)?.resource.key === resource.key,
			),
	);
	const quickOpen = React.useMemo(
		() =>
			sessions === null
				? null
				: new FileQuickOpen({
						canGoToLine,
						goToLine,
						picker: quickInput,
						searchActions,
						sessions,
						storage: recordStorage,
						unsaved,
					}),
		[canGoToLine, goToLine, quickInput, recordStorage, searchActions, sessions, unsaved],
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
			const input = tabs.tabs.find((tab) => tab.id === tabs.activeId)?.input;
			if (input?.kind === 'file' || input?.kind === 'search-file') {
				quickOpen.record(workspaceId, input.resource);
			}
		};
		recordActive();
		return state.subscribe(recordActive);
	}, [quickOpen, workspaceId, workspaceTabs]);
	// VS Code's Quick Open opens a pinned editor, and focuses it unless it opened in the background.
	const openChoice = useMemoizedFn((choice: FileQuickOpenChoice, focus: boolean) =>
		openFile(
			{
				focus,
				grant: choice.granted ? 'quick-open' : undefined,
				preview: false,
				resource: choice.resource,
				selection: choice.range ?? undefined,
				workspaceId: choice.workspaceId,
			},
			{ scope: actionScope, source: 'programmatic' },
		),
	);
	const openInBackground = useMemoizedFn((choice: FileQuickOpenChoice) => {
		reportActionOutcome('programmatic', () => openChoice(choice, false));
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
							const choice = await quickOpen.show(
								workspaceId,
								intl,
								openInBackground,
								AbortSignal.any([context.signal, registered.signal]),
							);
							if (choice === null) return { kind: 'cancelled' };
							context.markCommitted();
							return openChoice(choice, true).completion;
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
								if (!quickInput.navigate(direction, quickNavigateKeys(id))) return SCOPE_CHANGED;
								context.markCommitted();
								return { kind: 'completed' };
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
		typedRuntime,
		workspaceId,
	]);
	const recentFiles = useMemoizedFn((id: string) => quickOpen?.recent(id) ?? NO_FILES);
	return { recentFiles };
}
