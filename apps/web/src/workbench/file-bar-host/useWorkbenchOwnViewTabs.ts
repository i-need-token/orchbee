import type {
	ActionExecution,
	ActionExecutionContext,
	ActionInvocation,
	ActionResult,
	ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import * as React from 'react';

import {
	fileTabIcon,
	fileTabPath,
	projectFileOverlayRow,
	splitFileTabPath,
	useUnsavedFileTabLists,
	type FileOverlayChanges,
	type FileTab,
} from '../../file-overlay';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchOwnViewTabs } from '../types/workbench-own-view-tabs';
import { subscribeToNothing } from '../utils/subscribeToNothing';
import { fileTabCloseSettled } from './fileTabCloseSettled';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchOwnViewTabsOptions {
	/** The Workbench's own scope, where the overlay's Actions resolve. */
	readonly actionScope: ActionScope;
	/** Source Control's changes in the active Workspace; null until the File Bar serves them. */
	readonly changes: FileOverlayChanges | null;
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'ownViewRowMenu' | 'ownViewRows' | 'typedRuntime' | 'workspaceTabs'
	>;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
}

interface OwnViewIcon {
	readonly icon: React.ReactNode;
	readonly path: string;
	readonly view: ReturnType<typeof fileTabIcon>;
}

const NO_TABS: readonly FileTab[] = [];

/** Follows a lower Action that a Tab's own Action runs, whose cancel cancels it too. */
async function followAction(
	context: ActionExecutionContext,
	scope: ActionScope,
	start: (invocation: ActionInvocation) => ActionExecution<void>,
): Promise<ActionResult<void>> {
	const execution = start({ scope, source: context.source });
	const cancel = (): void => execution.cancel();
	context.signal.addEventListener('abort', cancel, { once: true });
	try {
		const result = await execution.completion;
		if (result.kind === 'completed') context.markCommitted();
		return result;
	} finally {
		context.signal.removeEventListener('abort', cancel);
	}
}

/** Each view's icon, as its file's Tab has it; one keeps its element while it shows the same. */
function useOwnViewIcons(tabs: readonly FileTab[]): ReadonlyMap<string, React.ReactNode> {
	const last = React.useRef<ReadonlyMap<string, OwnViewIcon>>(new Map());
	return React.useMemo(() => {
		const icons = new Map<string, OwnViewIcon>();
		for (const { id, input } of tabs) {
			const path = fileTabPath(input);
			const view = fileTabIcon(input);
			const prior = last.current.get(id);
			if (prior !== undefined && prior.path === path && prior.view === view) {
				icons.set(id, prior);
				continue;
			}
			const icon =
				view === null
					? React.createElement(FileIcon, { name: splitFileTabPath(path).name, path })
					: React.createElement(ProductIcon, { name: view });
			icons.set(id, { icon, path, view });
		}
		last.current = icons;
		return new Map([...icons].map(([id, { icon }]) => [id, icon]));
	}, [tabs]);
}

/**
 * The Tabs of the views this window alone holds in the shown Workspace, in its floating window's row
 * and in those of its docked Areas; null outside a Workspace.
 */
export function useWorkbenchOwnViewTabs({
	actionScope,
	changes,
	fileOverlay: { ownViewRowMenu, ownViewRows, typedRuntime, workspaceTabs },
	reportActionOutcome,
	workspaceId,
}: UseWorkbenchOwnViewTabsOptions): WorkbenchOwnViewTabs | null {
	const store = workspaceId === null ? null : workspaceTabs(workspaceId).store;
	const row = store === null ? null : projectFileOverlayRow(store).state;
	const readTabs = () => row?.getState().tabs ?? null;
	const state = React.useSyncExternalStore(
		row?.subscribe ?? subscribeToNothing,
		readTabs,
		readTabs,
	);
	// The views that docked rows hold are this window's own as well, whose Tabs show the same.
	const readAll = () => store?.state.getState().tabs.tabs ?? NO_TABS;
	const all = React.useSyncExternalStore(
		store?.state.subscribe ?? subscribeToNothing,
		readAll,
		readAll,
	);
	const tabs = React.useMemo(() => all.filter((tab) => tab.panel !== true), [all]);
	const icons = useOwnViewIcons(tabs);
	const unsavedLists = useUnsavedFileTabLists(tabs, changes);
	const unsavedIds = React.useMemo(
		() =>
			new Set(
				tabs.filter(({ id, unsaved }) => unsaved || unsavedLists.has(id)).map(({ id }) => id),
			),
		[tabs, unsavedLists],
	);
	const previewId = state?.previewId ?? null;
	const keep = useMemoizedFn((tabId: string) => {
		if (workspaceId === null) return;
		const input = { tabId, workspaceId };
		reportActionOutcome('pointer', () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.keepFileOverlayTab, input, {
				scope: actionScope,
				source: 'pointer',
			}),
		);
	});
	const selectFromMenu = useMemoizedFn((tabId: string) => {
		if (workspaceId === null) return;
		const input = { open: { focus: true, pinned: false }, tabId, workspaceId };
		reportActionOutcome('menu', () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.selectFileOverlayTab, input, {
				scope: actionScope,
				source: 'menu',
			}),
		);
	});
	return React.useMemo(() => {
		if (workspaceId === null) return null;
		/** Several of the tabs as an Action that acts on them all names them. */
		const named = ([tabId = '', ...others]: readonly string[]) =>
			({ list: 'pointer', others, tabId, workspaceId }) as const;
		return {
			close: async (context, tabIds) => {
				const result = await followAction(context, actionScope, (invocation) =>
					typedRuntime.execute(WORKBENCH_ACTION_IDS.closeFileOverlayTab, named(tabIds), invocation),
				);
				if (result.kind !== 'completed') return result;
				const { store: asked } = workspaceTabs(workspaceId);
				const closed = await fileTabCloseSettled(asked, ({ id }) => tabIds.includes(id));
				return closed ? result : { kind: 'cancelled' };
			},
			icons,
			keep,
			menuRows: ownViewRows,
			move: (context, tabIds, before) =>
				followAction(context, actionScope, (invocation) =>
					typedRuntime.execute(
						WORKBENCH_ACTION_IDS.moveFileOverlayTab,
						{ before, tabIds, workspaceId },
						invocation,
					),
				),
			previewId,
			rowMenu: ownViewRowMenu,
			select: (context, tabId) =>
				followAction(context, actionScope, (invocation) =>
					typedRuntime.execute(
						WORKBENCH_ACTION_IDS.selectFileOverlayTab,
						{ open: { focus: true, pinned: false }, tabId, workspaceId },
						invocation,
					),
				),
			selectFromMenu,
			setPinned: (context, tabIds, pinned) =>
				followAction(context, actionScope, (invocation) =>
					typedRuntime.execute(
						pinned
							? WORKBENCH_ACTION_IDS.pinFileOverlayTab
							: WORKBENCH_ACTION_IDS.unpinFileOverlayTab,
						named(tabIds),
						invocation,
					),
				),
			show: (tabId) => {
				workspaceTabs(workspaceId).dispatch({ id: tabId, type: 'tab-activated' });
			},
			unsavedIds,
		};
	}, [
		actionScope,
		icons,
		keep,
		ownViewRowMenu,
		ownViewRows,
		previewId,
		selectFromMenu,
		typedRuntime,
		unsavedIds,
		workspaceId,
		workspaceTabs,
	]);
}
