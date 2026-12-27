import type { ActionAvailability } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import type { TabStripDragDetach, TabStripTabCreationIntent } from '@orchbee/tab-strip';
import * as React from 'react';

import type { WorkbenchOwnViewRowSource } from '../../model/workbench-own-view-row';
import { WorkbenchOwnViewRow } from '../../model/WorkbenchOwnViewRow';
import type { WorkbenchProjectWorkspaceRuntime } from '../../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../types/workbench-action-menu';
import type { WorkbenchOwnViewTabs } from '../../types/workbench-own-view-tabs';
import { WorkbenchActionContextMenuItems } from '../workbench-action-context-menu-items/WorkbenchActionContextMenuItems';
import { WorkbenchTabBar } from '../workbench-tab-bar/WorkbenchTabBar';
import { useOwnViewRowCallbacks } from './hooks/useOwnViewRowCallbacks';

type TabBarProps = React.ComponentProps<typeof WorkbenchTabBar>;

/** The row of its Area as any Area's; without an Area it has neither its Tabs nor its menu. */
interface WorkbenchOwnViewTabRowProps extends Pick<
	TabBarProps,
	| 'actionRuntime'
	| 'areaMenu'
	| 'contentDrops'
	| 'floating'
	| 'focusRequest'
	| 'getTabCreationAvailability'
	| 'groupMenuItems'
	| 'marked'
	| 'moveMenu'
	| 'newTabSections'
	| 'onBlankDoubleClick'
	| 'onBlankPointerDown'
	| 'onCloseTabs'
	| 'onNewTerminal'
	| 'onRestoreArea'
	| 'onSelectTab'
	| 'onSetTabTitle'
	| 'onSparesSession'
	| 'onTabDragDetach'
	| 'onTabsChange'
	| 'panelWorkspaceStore'
	| 'parentActionScope'
	| 'preview'
	| 'reserveFileBarToggleSpace'
	| 'reserveSidebarToggleSpace'
	| 'reserveWindowControlsSpace'
	| 'statusAdornments'
	| 'tabIdentityIcons'
	| 'tabMenuItems'
	| 'tabStripMessages'
	| 'tabTitleMarks'
	| 'terminalContextId'
	| 'titleBar'
	| 'unsavedContents'
> {
	/**
	 * The row that maximizes this row's docked Area or restores it, for the menu of a Tab that shows a
	 * view of this window's own, as the menu of every other Tab of the row has it; `before` shows that
	 * Tab first, with the keys. Absent in the floating window's row, whose window expands instead.
	 */
	readonly ownViewMaximizeRow?:
		| ((before: () => void) => WorkbenchActionMenuCommand | null)
		| undefined;
	/** The Tabs of the views this window alone holds; null until it can show any. */
	readonly ownViewTabs: WorkbenchOwnViewTabs | null;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/**
	 * The row as its window keeps it, the floating window's or a docked Area's: the same for as long as
	 * the row is drawn.
	 */
	readonly source: WorkbenchOwnViewRowSource;
}

const NO_OWN_IDS: ReadonlySet<string> = new Set();

/** A menu's rows with Maximize before the row that moves its Tab out, as every menu with both has them. */
function withMaximize(
	rows: readonly WorkbenchActionMenuEntry[],
	maximize: WorkbenchActionMenuCommand | null,
): readonly WorkbenchActionMenuEntry[] {
	if (maximize === null) return rows;
	const move = rows.findIndex(({ id }) => id === 'move-float');
	const at = move === -1 ? rows.length : move;
	return [...rows.slice(0, at), maximize, ...rows.slice(at)];
}

/**
 * One row of Tabs that holds views of this window's own among those of its Area, such as a new file's
 * text: the row of a Workspace's floating window, or that of a docked Area. Each Tab stands, moves,
 * pins, closes and takes the keyboard as any Tab does, whoever holds what it shows. A row without such
 * views is its Area's own.
 */
export function WorkbenchOwnViewTabRow({
	actionRuntime,
	areaMenu,
	contentDrops,
	floating,
	focusRequest,
	getTabCreationAvailability,
	groupMenuItems,
	marked,
	moveMenu,
	newTabSections,
	onBlankDoubleClick,
	onBlankPointerDown,
	onCloseTabs,
	onNewTerminal,
	onRestoreArea,
	onSelectTab,
	onSetTabTitle,
	onSparesSession,
	onTabDragDetach,
	onTabsChange,
	ownViewMaximizeRow,
	ownViewTabs,
	panelWorkspaceStore,
	parentActionScope,
	preview,
	reserveFileBarToggleSpace,
	reserveSidebarToggleSpace,
	reserveWindowControlsSpace,
	runtime,
	source,
	statusAdornments,
	tabIdentityIcons,
	tabMenuItems,
	tabStripMessages,
	tabTitleMarks,
	terminalContextId,
	titleBar,
	unsavedContents,
}: WorkbenchOwnViewTabRowProps): React.ReactNode {
	const showOwnView = useMemoizedFn((tabId: string) => ownViewTabs?.show(tabId));
	const [row] = React.useState(() => new WorkbenchOwnViewRow({ runtime, showOwnView, source }));
	const tabModel = React.useSyncExternalStore(row.subscribe, row.getModel, row.getModel);
	const readOwnTabs = () => source.read().ownViews.tabs;
	const ownTabs = React.useSyncExternalStore(source.subscribe, readOwnTabs, readOwnTabs);
	const ownIds = React.useMemo(
		() => (ownTabs.length === 0 ? NO_OWN_IDS : new Set(ownTabs.map(({ id }) => id))),
		[ownTabs],
	);
	const own = ownIds.size === 0 ? null : ownViewTabs;
	const callbacks = useOwnViewRowCallbacks({
		onCloseTabs,
		onSelectTab,
		onTabsChange,
		ownIds,
		ownViewTabs,
		row,
		source,
	});
	const ownViews = React.useMemo(
		() => (own === null ? undefined : { ids: ownIds, unsavedIds: own.unsavedIds }),
		[own, ownIds],
	);
	const icons = React.useMemo(
		() => (own === null ? tabIdentityIcons : new Map([...(tabIdentityIcons ?? []), ...own.icons])),
		[own, tabIdentityIcons],
	);
	const keepPreview = useMemoizedFn((keptFrom: 'pointer', tabId: string) => {
		if (ownIds.has(tabId)) ownViewTabs?.keep(tabId);
		else preview?.keep(keptFrom, tabId);
	});
	const ownPreviewId =
		own !== null && own.previewId !== null && ownIds.has(own.previewId) ? own.previewId : null;
	const previews = React.useMemo(
		() =>
			ownPreviewId === null
				? preview
				: { ids: new Set([...(preview?.ids ?? []), ownPreviewId]), keep: keepPreview },
		[keepPreview, ownPreviewId, preview],
	);
	// A view this window alone holds has no second Tab, and no other Area could show it.
	const creationOf = useMemoizedFn((intent: TabStripTabCreationIntent): ActionAvailability => {
		if (intent.kind === 'duplicate' && intent.tabIds.some((id) => ownIds.has(id))) {
			return { kind: 'hidden' };
		}
		return getTabCreationAvailability?.(intent) ?? { kind: 'enabled' };
	});
	const detachTabs = useMemoizedFn(
		(detach: TabStripDragDetach, icon: React.ReactNode) =>
			!detach.tabIds.some((id) => ownIds.has(id)) && onTabDragDetach?.(detach, icon) === true,
	);
	const menuItems = useMemoizedFn((tabId: string): React.ReactNode => {
		if (!ownIds.has(tabId)) return tabMenuItems?.(tabId);
		const entries = withMaximize(
			ownViewTabs?.menuRows(tabId) ?? [],
			ownViewMaximizeRow?.(() => ownViewTabs?.selectFromMenu(tabId)) ?? null,
		);
		return entries.length === 0 ? null : <WorkbenchActionContextMenuItems entries={entries} />;
	});
	return (
		<WorkbenchTabBar
			actionRuntime={actionRuntime}
			areaMenu={areaMenu}
			contentDrops={contentDrops}
			floating={floating}
			focusRequest={focusRequest}
			getTabCreationAvailability={creationOf}
			groupMenuItems={groupMenuItems}
			marked={marked}
			moveMenu={moveMenu}
			newTabSections={newTabSections}
			onBlankDoubleClick={onBlankDoubleClick}
			onBlankPointerDown={onBlankPointerDown}
			onCloseTabs={callbacks.onCloseTabs}
			onNewTerminal={onNewTerminal}
			onRestoreArea={onRestoreArea}
			onSelectTab={callbacks.onSelectTab}
			onSetTabTitle={onSetTabTitle}
			onSparesSession={onSparesSession}
			onTabDragDetach={onTabDragDetach === undefined ? undefined : detachTabs}
			onTabsChange={callbacks.onTabsChange}
			ownViews={ownViews}
			panelWorkspaceStore={panelWorkspaceStore}
			parentActionScope={parentActionScope}
			preview={previews}
			reserveFileBarToggleSpace={reserveFileBarToggleSpace}
			reserveSidebarToggleSpace={reserveSidebarToggleSpace}
			reserveWindowControlsSpace={reserveWindowControlsSpace}
			statusAdornments={statusAdornments}
			tabIdentityIcons={icons}
			tabMenuItems={menuItems}
			tabModel={tabModel}
			tabStripMessages={tabStripMessages}
			tabTitleMarks={tabTitleMarks}
			terminalContextId={terminalContextId}
			titleBar={titleBar}
			unsavedContents={unsavedContents}
		/>
	);
}
