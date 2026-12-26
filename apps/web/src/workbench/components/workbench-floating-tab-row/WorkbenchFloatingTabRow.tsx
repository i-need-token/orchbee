import type { ActionAvailability } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import type { TabStripDragDetach, TabStripTabCreationIntent } from '@orchbee/tab-strip';
import * as React from 'react';

import { WorkbenchFloatingRow } from '../../model/WorkbenchFloatingRow';
import type { WorkbenchFloatingWindows } from '../../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchOwnViewTabs } from '../../types/workbench-own-view-tabs';
import { WorkbenchActionContextMenuItems } from '../workbench-action-context-menu-items/WorkbenchActionContextMenuItems';
import { WorkbenchTabBar } from '../workbench-tab-bar/WorkbenchTabBar';
import { useFloatingRowCallbacks } from './hooks/useFloatingRowCallbacks';

type TabBarProps = React.ComponentProps<typeof WorkbenchTabBar>;

/** The row of the window's Area as any Area's; without an Area it has neither its Tabs nor its menu. */
interface WorkbenchFloatingTabRowProps extends Pick<
	TabBarProps,
	| 'actionRuntime'
	| 'areaMenu'
	| 'contentDrops'
	| 'groupMenuItems'
	| 'moveMenu'
	| 'newTabSections'
	| 'onCloseTabs'
	| 'onNewTerminal'
	| 'onSelectTab'
	| 'onSetTabTitle'
	| 'onTabDragDetach'
	| 'onTabsChange'
	| 'panelWorkspaceStore'
	| 'parentActionScope'
	| 'preview'
	| 'statusAdornments'
	| 'tabIdentityIcons'
	| 'tabMenuItems'
	| 'tabStripMessages'
	| 'tabTitleMarks'
	| 'terminalContextId'
	| 'unsavedContents'
> {
	/** What a double click on the row's blank space does, in place of the strip's new Tab. */
	readonly onBlankDoubleClick: () => void;
	/** The Tabs of the views this window alone holds; null until it can show any. */
	readonly ownViewTabs: WorkbenchOwnViewTabs | null;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	readonly windows: WorkbenchFloatingWindows;
	readonly workspaceId: string;
}

const NO_OWN_IDS: ReadonlySet<string> = new Set();

/**
 * The one row of Tabs of a Workspace's floating window: those of its Area and, among them, those of
 * the views this window alone holds, such as a new file's text. Each stands, moves, pins, closes and
 * takes the keyboard as any Tab does, whoever holds what it shows. The row is the window's title bar,
 * so a double click on its blank space is the window's to answer, not the strip's new Tab.
 */
export function WorkbenchFloatingTabRow({
	actionRuntime,
	areaMenu,
	contentDrops,
	groupMenuItems,
	moveMenu,
	newTabSections,
	onBlankDoubleClick,
	onCloseTabs,
	onNewTerminal,
	onSelectTab,
	onSetTabTitle,
	onTabDragDetach,
	onTabsChange,
	ownViewTabs,
	panelWorkspaceStore,
	parentActionScope,
	preview,
	runtime,
	statusAdornments,
	tabIdentityIcons,
	tabMenuItems,
	tabStripMessages,
	tabTitleMarks,
	terminalContextId,
	unsavedContents,
	windows,
	workspaceId,
}: WorkbenchFloatingTabRowProps): React.ReactNode {
	const showOwnView = useMemoizedFn((tabId: string) => ownViewTabs?.show(tabId));
	const [row] = React.useState(
		() => new WorkbenchFloatingRow({ runtime, showOwnView, windows, workspaceId }),
	);
	const tabModel = React.useSyncExternalStore(row.subscribe, row.getModel, row.getModel);
	const readOwnTabs = () => windows.of(workspaceId).ownViews.tabs;
	const ownTabs = React.useSyncExternalStore(windows.subscribe, readOwnTabs, readOwnTabs);
	const ownIds = React.useMemo(
		() => (ownTabs.length === 0 ? NO_OWN_IDS : new Set(ownTabs.map(({ id }) => id))),
		[ownTabs],
	);
	const own = ownIds.size === 0 ? null : ownViewTabs;
	const callbacks = useFloatingRowCallbacks({
		onCloseTabs,
		onSelectTab,
		onTabsChange,
		ownIds,
		ownViewTabs,
		row,
		windows,
		workspaceId,
	});
	const ownViews = React.useMemo(
		() => (own === null ? undefined : { ids: ownIds, unsavedIds: own.unsavedIds }),
		[own, ownIds],
	);
	const icons = React.useMemo(
		() => (own === null ? tabIdentityIcons : new Map([...(tabIdentityIcons ?? []), ...own.icons])),
		[own, tabIdentityIcons],
	);
	const keepPreview = useMemoizedFn((source: 'pointer', tabId: string) => {
		if (ownIds.has(tabId)) ownViewTabs?.keep(tabId);
		else preview?.keep(source, tabId);
	});
	const ownPreviewId = own?.previewId ?? null;
	const previews = React.useMemo(
		() =>
			ownPreviewId === null
				? preview
				: { ids: new Set([...(preview?.ids ?? []), ownPreviewId]), keep: keepPreview },
		[keepPreview, ownPreviewId, preview],
	);
	// A view this window alone holds has no second Tab, and no other Area could show it.
	const creationOf = useMemoizedFn(
		(intent: TabStripTabCreationIntent): ActionAvailability => ({
			kind:
				intent.kind === 'duplicate' && intent.tabIds.some((id) => ownIds.has(id))
					? 'hidden'
					: 'enabled',
		}),
	);
	const detachTabs = useMemoizedFn(
		(detach: TabStripDragDetach, icon: React.ReactNode) =>
			!detach.tabIds.some((id) => ownIds.has(id)) && onTabDragDetach?.(detach, icon) === true,
	);
	const menuItems = useMemoizedFn((tabId: string): React.ReactNode => {
		if (!ownIds.has(tabId)) return tabMenuItems?.(tabId);
		const entries = ownViewTabs?.menuRows(tabId) ?? [];
		return entries.length === 0 ? null : <WorkbenchActionContextMenuItems entries={entries} />;
	});
	return (
		<WorkbenchTabBar
			actionRuntime={actionRuntime}
			areaMenu={areaMenu ?? own?.rowMenu}
			contentDrops={contentDrops}
			floating
			focusRequest={0}
			getTabCreationAvailability={creationOf}
			groupMenuItems={groupMenuItems}
			moveMenu={moveMenu}
			newTabSections={newTabSections}
			onBlankDoubleClick={onBlankDoubleClick}
			onCloseTabs={callbacks.onCloseTabs}
			onNewTerminal={onNewTerminal}
			onSelectTab={callbacks.onSelectTab}
			onSetTabTitle={onSetTabTitle}
			onTabDragDetach={onTabDragDetach === undefined ? undefined : detachTabs}
			onTabsChange={callbacks.onTabsChange}
			ownViews={ownViews}
			panelWorkspaceStore={panelWorkspaceStore}
			parentActionScope={parentActionScope}
			preview={previews}
			reserveSidebarToggleSpace={false}
			statusAdornments={statusAdornments}
			tabIdentityIcons={icons}
			tabMenuItems={menuItems}
			tabModel={tabModel}
			tabStripMessages={tabStripMessages}
			tabTitleMarks={tabTitleMarks}
			terminalContextId={terminalContextId}
			unsavedContents={unsavedContents}
		/>
	);
}
