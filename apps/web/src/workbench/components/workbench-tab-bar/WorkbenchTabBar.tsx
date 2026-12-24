import type {
	ActionAvailability,
	ActionExecution,
	ActionRuntime,
	ActionScope,
} from '@orchbee/actions';
import {
	TabStrip,
	type TabModel,
	type TabStripChangeCallback,
	type TabStripCloseCallback,
	type TabStripDragDetach,
	type TabStripMessages,
	type TabStripNewTabSection,
	type TabStripNewTabRequest,
	TabStripOrientation,
	type TabStripSelectCallback,
	type TabStatusAdornment,
	type TabStripTabCreationIntent,
	type TabTitleMark,
} from '@orchbee/tab-strip';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { ProductIcon } from '@orchbee/ui/components';
import {
	memo,
	useLayoutEffect,
	useMemo,
	useState,
	useSyncExternalStore,
	type PointerEvent,
	type ReactNode,
	type SyntheticEvent,
} from 'react';

import { useTabRowShare } from '../../hooks/useTabRowShare';
import type { WorkbenchRowContentPlaceGiver } from '../../hooks/useWorkbenchRowContentActions';
import { useWorkbenchTabIcons } from '../../hooks/useWorkbenchTabIcons';
import { useWorkbenchUnsavedTabs } from '../../hooks/useWorkbenchUnsavedTabs';
import { rowBoundaryOf } from '../../model/workbench-floating-row';
import type { WorkbenchActionMenuEntry } from '../../types/workbench-action-menu';
import { subscribeToNothing } from '../../utils/subscribeToNothing';
import { NameDialog } from '../name-dialog/NameDialog';
import { WorkbenchActionContextMenuContent } from '../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { TabMoveMenu } from './components/tab-move-menu/TabMoveMenu';
import { TabRowAreaMenu } from './components/tab-row-area-menu/TabRowAreaMenu';
import type { PanelWorkspaceStore } from '../workbench-panel-workspace/model/PanelWorkspaceStore';
import { useRowBelowPlaces } from './hooks/useRowBelowPlaces';
import { useRowSparesSession } from './hooks/useRowSparesSession';
import { tabTakesTitle } from '../../utils/tabTakesTitle';
import { useTabGroupNameDialog } from './hooks/useTabGroupNameDialog';
import { useWorkbenchTabRowDrop, type WorkbenchTabRowDrops } from './hooks/useWorkbenchTabRowDrop';
import styles from './WorkbenchTabBar.module.css';

/** A press on these belongs to a Tab, a group or a control, never to the row's own blank space. */
const NOT_BLANK = '[role="tab"], button, input, [data-tab-id], [data-group-id]';

/** Whether a press lands on the row's blank space, after the last Tab included. */
function onBlankSpace({ currentTarget, target }: SyntheticEvent): boolean {
	return (
		target instanceof Element &&
		currentTarget.contains(target) &&
		target.closest(NOT_BLANK) === null
	);
}

const NO_TABS: ReadonlySet<string> = new Set();

/** The Tabs in preview: the one of an Area, and the one of the views this window alone holds. */
export interface WorkbenchPreviewTab {
	readonly ids: ReadonlySet<string>;
	readonly keep: (source: 'pointer', tabId: string) => void;
}

/** The Tabs of a floating window's row that its Area does not hold: views this window alone has. */
interface WorkbenchTabBarOwnViews {
	readonly ids: ReadonlySet<string>;
	/** Those with unsaved text. */
	readonly unsavedIds: ReadonlySet<string>;
}

interface WorkbenchTabBarProps {
	readonly actionRuntime: ActionRuntime;
	/**
	 * The Area's menu, which a right-click on the row's blank space opens, and the ⋯ at a docked row's
	 * end too; absent for a Workspace's only docked Area of Tabs.
	 */
	readonly areaMenu?: (() => readonly WorkbenchActionMenuEntry[]) | undefined;
	/**
	 * Takes the place at the row's end, before its own controls, where a file alone in the shown Tab
	 * draws its title actions, as VS Code's editor title does; absent where the row offers none.
	 */
	readonly contentActions?: WorkbenchRowContentPlaceGiver | undefined;
	/** The rows that file's More Actions adds to the row's ⋯; null without any. */
	readonly contentMenuRows?: ReactNode;
	/**
	 * Drops of a dragged content or whole Panel, which becomes a new Tab of `terminalContextId`, this
	 * row's Area; absent where contents do not move.
	 */
	readonly contentDrops?: WorkbenchTabRowDrops | undefined;
	readonly parentActionScope: ActionScope;
	readonly newTabSections?: readonly TabStripNewTabSection[] | undefined;
	readonly onNewTerminal: ((request: TabStripNewTabRequest) => ActionExecution) | undefined;
	readonly onCloseTabs?: TabStripCloseCallback | undefined;
	readonly focusRequest: number;
	readonly getTabCreationAvailability?:
		| ((intent: TabStripTabCreationIntent) => ActionAvailability)
		| undefined;
	/**
	 * The mobile layout's Tab list: a vertical strip at the host's full width without its own
	 * controls or New Tab button, which the list leads with instead. Otherwise the strip is
	 * horizontal; the person does not choose its direction.
	 */
	readonly fill?: boolean | undefined;
	/**
	 * Whether the row stands in the floating window's, which is no window drag region and leaves no
	 * place for the window's own controls.
	 */
	readonly floating?: boolean | undefined;
	/** Whether the keys act on this row's Area, where the window shows several docked ones. */
	readonly marked?: boolean | undefined;
	/** The keyboard's Move to menu of one of the row's Tabs, open below it; absent while closed. */
	readonly moveMenu?:
		| {
				readonly entries: readonly WorkbenchActionMenuEntry[];
				readonly onClose: () => void;
				readonly tabId: string;
		  }
		| undefined;
	readonly onDraggingChange?: ((dragging: boolean) => void) | undefined;
	/**
	 * Follows a press on the row's blank space, which a drag turns into moving its docked Area among
	 * several, under the shown Tab's `icon`; absent, the press does nothing of its own.
	 */
	readonly onBlankPointerDown?:
		| ((event: PointerEvent<HTMLElement>, icon: ReactNode) => void)
		| undefined;
	/** What a double click on the row's blank space starts; absent, it starts a new terminal's Tab. */
	readonly onBlankDoubleClick?: (() => void) | undefined;
	/**
	 * Carries on a drag of a Tab, or of a Tab Group by its name, that left the row, under the first
	 * one's `icon`, and answers whether it does; absent, such a drag stays in the row.
	 */
	readonly onTabDragDetach?: ((detach: TabStripDragDetach, icon: ReactNode) => boolean) | undefined;
	readonly onSelectTab?: TabStripSelectCallback | undefined;
	readonly onSetTabTitle?: ((tabId: string) => void) | undefined;
	readonly onTabsChange: TabStripChangeCallback | undefined;
	/**
	 * Hears whether the row, which stands at the window's top start with the Sidebar hidden, is wide
	 * enough for the Session switcher beside the sidebar button.
	 */
	readonly onSparesSession?: ((spares: boolean) => void) | undefined;
	/** Keeps a place at the end for the File Bar button, which floats over it. */
	readonly reserveFileBarToggleSpace?: boolean | undefined;
	readonly reserveSidebarToggleSpace: boolean;
	/** Keeps a place at the end for a desktop window's own controls, which draw over it there. */
	readonly reserveWindowControlsSpace?: boolean | undefined;
	/** Whether the row stands at the window's top, where its free space is part of the title bar. */
	readonly titleBar?: boolean | undefined;
	readonly tabIdentityIcons?: ReadonlyMap<string, ReactNode> | undefined;
	/**
	 * The Area's Panels, whose focused Panel's file gives its Tab the file's icon, and whose unsaved
	 * files give it the unsaved dot.
	 */
	readonly panelWorkspaceStore?: PanelWorkspaceStore | undefined;
	/** The Workbench's own rows of a Tab's menu, such as Change machine. */
	readonly tabMenuItems?: ((tabId: string) => ReactNode) | undefined;
	/** The Workbench's own rows of a Tab Group's menu, such as Move group to. */
	readonly groupMenuItems?: ((groupId: string) => ReactNode) | undefined;
	/** The Tabs in the row's order, the `ownViews` among them. */
	readonly tabModel: TabModel;
	readonly ownViews?: WorkbenchTabBarOwnViews | undefined;
	/** The machine each Tab names after its title, where it differs from its Workspace's. */
	readonly tabTitleMarks?: ReadonlyMap<string, TabTitleMark> | undefined;
	readonly statusAdornments?: ReadonlyMap<string, Readonly<TabStatusAdornment>> | undefined;
	readonly tabStripMessages: TabStripMessages;
	/** Touch rows: 44 px targets 2 px apart. */
	readonly touchUi?: boolean | undefined;
	/** The Area of Tabs this row shows, which a dropped content joins. */
	readonly terminalContextId?: string | undefined;
	/** The file contents with unsaved text, this window's or another's. */
	readonly unsavedContents?: ReadonlySet<string> | undefined;
	/**
	 * The Tabs whose file the next one opened for a look replaces, which show their titles in italics;
	 * `keep` keeps one, as a double-click on it asks.
	 */
	readonly preview?: WorkbenchPreviewTab | undefined;
}

export const WorkbenchTabBar = memo(function WorkbenchTabBar({
	actionRuntime,
	areaMenu,
	contentActions,
	contentDrops,
	contentMenuRows = null,
	fill = false,
	floating = false,
	newTabSections,
	onNewTerminal,
	onCloseTabs,
	onDraggingChange,
	onBlankDoubleClick,
	onBlankPointerDown,
	onTabDragDetach,
	focusRequest,
	getTabCreationAvailability,
	marked = false,
	moveMenu,
	onSelectTab,
	onSetTabTitle,
	onSparesSession,
	onTabsChange,
	ownViews,
	parentActionScope,
	reserveFileBarToggleSpace = false,
	reserveSidebarToggleSpace,
	reserveWindowControlsSpace = false,
	titleBar = false,
	tabIdentityIcons,
	panelWorkspaceStore,
	tabMenuItems,
	groupMenuItems,
	tabModel,
	tabTitleMarks,
	statusAdornments,
	tabStripMessages,
	touchUi = false,
	terminalContextId,
	unsavedContents,
	preview,
}: WorkbenchTabBarProps): ReactNode {
	const groupName = useTabGroupNameDialog(tabModel);
	const identityIcons = useWorkbenchTabIcons(panelWorkspaceStore, tabIdentityIcons);
	const unsavedInArea = useWorkbenchUnsavedTabs(panelWorkspaceStore, unsavedContents);
	const unsavedTabIds = useMemo(
		() =>
			ownViews === undefined
				? unsavedInArea
				: new Set([...(unsavedInArea ?? NO_TABS), ...ownViews.unsavedIds]),
		[ownViews, unsavedInArea],
	);
	const keepPreviewTab = useMemoizedFn((tabId: string) => preview?.keep('pointer', tabId));
	const [root, setRoot] = useState<HTMLDivElement | null>(null);
	const ownIds = ownViews?.ids ?? NO_TABS;
	useWorkbenchTabRowDrop(root, contentDrops, terminalContextId, tabModel, fill, ownIds);
	const rowDrag = contentDrops?.rowDrag;
	const subscribeToDrag = rowDrag?.subscribe ?? subscribeToNothing;
	const readLanding = () => rowDrag?.landing(terminalContextId) ?? null;
	const landing = useSyncExternalStore(subscribeToDrag, readLanding, readLanding);
	// The place is one among the Area's Tabs, beside which the row holds the own views.
	const insertionGap = useMemo(() => {
		if (landing === null || ownIds.size === 0) return landing;
		const { among, index, pinned, rowIndex } = landing;
		return {
			...landing,
			among: new Set([...among, ...ownIds]),
			index: rowIndex ?? rowBoundaryOf(tabModel.getSnapshot().tabs, ownIds, index, pinned),
		};
	}, [landing, ownIds, tabModel]);
	const readCarried = () => rowDrag?.carried();
	const carriedTabIds = useSyncExternalStore(subscribeToDrag, readCarried, readCarried);
	const iconOf = (tabId: string | null | undefined): ReactNode =>
		identityIcons?.get(tabId ?? '') ?? <ProductIcon name='terminal' />;
	const detachTab = useMemoizedFn(
		(detach: TabStripDragDetach) => onTabDragDetach?.(detach, iconOf(detach.tabIds[0])) ?? false,
	);
	const orientation = fill ? TabStripOrientation.Vertical : TabStripOrientation.Horizontal;
	// A docked row shares its width out: its Tabs come first, and what finds no room is in its ⋯.
	const docked = !fill && !floating;
	const readTabCount = () => tabModel.getSnapshot().tabs.length;
	const tabCount = useSyncExternalStore(tabModel.subscribe, readTabCount, readTabCount);
	const [leadingPlace, setLeadingPlace] = useState<HTMLDivElement | null>(null);
	const [trailingPlaces, setTrailingPlaces] = useState<HTMLDivElement | null>(null);
	const below = useRowBelowPlaces(docked ? root : null, [leadingPlace, trailingPlaces], tabCount);
	const parts = [
		reserveSidebarToggleSpace,
		reserveFileBarToggleSpace,
		reserveWindowControlsSpace,
		below,
	].join();
	const share = useTabRowShare(docked ? root : null, tabCount, parts);
	useRowSparesSession(docked ? root : null, leadingPlace, tabCount, parts, below, onSparesSession);
	const { titleActions } = share;
	useLayoutEffect(() => contentActions?.spare(titleActions), [contentActions, titleActions]);
	const choices = (newTabSections ?? []).reduce((sum, section) => sum + section.choices.length, 0);
	const newTabInMenu = docked && (!share.newTab || (!share.newTabMenu && choices > 1));
	const leading = reserveSidebarToggleSpace ? (
		<>
			<div
				className={styles['leadingActions']}
				data-sidebar-toggle-place=''
				data-slot='workbench-tab-bar-leading-actions'
				data-tab-row-fixed='start'
				ref={setLeadingPlace}
			/>
			<div
				className={styles['sessionSwitcherPlace']}
				data-slot='workbench-tab-bar-session-switcher-place'
				data-tab-row-fixed='start'
			/>
		</>
	) : null;
	// The File Bar button's place, then a desktop window's own controls at the top end, where they draw
	// over the page.
	const trailing =
		reserveFileBarToggleSpace || reserveWindowControlsSpace ? (
			<div
				className={styles['trailingPlaces']}
				data-slot='workbench-tab-bar-trailing-places'
				data-tab-row-fixed='end'
				ref={setTrailingPlaces}
			>
				{reserveFileBarToggleSpace ? (
					<div
						className={styles['fileBarTogglePlace']}
						data-file-bar-toggle-place=''
						data-slot='workbench-tab-bar-file-bar-toggle-place'
					/>
				) : null}
				{reserveWindowControlsSpace ? (
					<div className={styles['trailingActions']} data-slot='workbench-tab-bar-trailing' />
				) : null}
			</div>
		) : null;
	return (
		<>
			{below ? (
				<div className={styles['topBand']} data-slot='workbench-tab-bar-top-band'>
					{leading}
					{trailing}
				</div>
			) : null}
			<div
				className={styles['root']}
				data-slot={floating ? 'workbench-floating-tab-bar' : 'workbench-tab-bar'}
				data-workbench-focus-region={floating ? undefined : 'tab-strip'}
				data-fill={fill || undefined}
				data-orientation={orientation}
				data-reserve-sidebar-toggle-space={reserveSidebarToggleSpace || undefined}
				data-title-bar={(titleBar && !floating && !below) || undefined}
				onPointerDown={(event) => {
					if (!onBlankSpace(event)) return;
					onBlankPointerDown?.(event, iconOf(tabModel.getSnapshot().activeTabId));
				}}
				ref={setRoot}
			>
				<TabStrip
					actionRuntime={actionRuntime}
					// Only the row's blank space opens the Area's menu; a Tab and a control keep theirs.
					blankContextMenu={
						areaMenu === undefined
							? undefined
							: () => <WorkbenchActionContextMenuContent entries={areaMenu()} />
					}
					focusRequest={focusRequest}
					horizontalTrailingActions={
						floating ? null : (
							<>
								{contentActions === undefined ? null : (
									<div
										className={styles['contentActions']}
										data-slot='workbench-tab-bar-content-actions'
										ref={contentActions.attach}
									/>
								)}
								{areaMenu === undefined && contentMenuRows === null && !newTabInMenu ? null : (
									<div className={styles['areaMenu']} data-slot='workbench-tab-bar-area-menu'>
										<TabRowAreaMenu
											entries={areaMenu}
											fileRows={contentMenuRows}
											newTabSections={newTabInMenu ? newTabSections : undefined}
										/>
									</div>
								)}
								{below ? null : trailing}
							</>
						)
					}
					horizontalLeadingActions={below ? null : leading}
					messages={tabStripMessages}
					model={tabModel}
					identityIcons={identityIcons}
					statusAdornments={statusAdornments}
					titleMarks={tabTitleMarks}
					unsavedTabIds={unsavedTabIds}
					previewTabIds={preview?.ids}
					onKeepPreviewTab={preview === undefined ? undefined : keepPreviewTab}
					onBlankDoubleClick={onBlankDoubleClick}
					onNewTab={onNewTerminal}
					onCloseTabs={onCloseTabs}
					onDraggingChange={onDraggingChange}
					onDragDetach={onTabDragDetach === undefined ? undefined : detachTab}
					getTabCreationAvailability={getTabCreationAvailability}
					onNameGroup={groupName.open}
					// No new group is made for now: the groups a Workspace already holds still show, rename
					// and ungroup.
					offerGroups={false}
					onSelectTab={onSelectTab}
					onSetTabTitle={onSetTabTitle}
					offersTabTitle={(tabId) =>
						!ownIds.has(tabId) &&
						(panelWorkspaceStore === undefined || tabTakesTitle(panelWorkspaceStore, tabId))
					}
					tabMenuItems={tabMenuItems}
					groupMenuItems={groupMenuItems}
					onTabsChange={onTabsChange}
					orientation={orientation}
					marked={marked}
					insertionGap={insertionGap}
					carriedTabIds={carriedTabIds}
					parentActionScope={parentActionScope}
					showGroupHoverCards={false}
					showHoverCardMemoryUsage={false}
					showHoverCardPreviews={false}
					showTabHoverCards={false}
					newTabSections={newTabSections}
					showNewTabButton={docked ? share.newTab : !fill && onNewTerminal !== undefined}
					showNewTabMenuButton={share.newTabMenu}
					touchUi={touchUi}
					ungroupedTabIds={ownIds}
					verticalFill={fill}
				/>
			</div>
			{moveMenu === undefined || root === null ? null : (
				<TabMoveMenu
					entries={moveMenu.entries}
					onClose={moveMenu.onClose}
					row={root}
					tabId={moveMenu.tabId}
					tabModel={tabModel}
				/>
			)}
			{groupName.dialog === null ? null : (
				<NameDialog
					blank={groupName.dialog.blank}
					messages={groupName.dialog.messages}
					name={groupName.dialog.name}
					onClose={groupName.dialog.close}
					onNameChange={groupName.dialog.setName}
					onSubmit={groupName.dialog.submit}
					submitLabel={groupName.dialog.submitLabel}
					title={groupName.dialog.title}
				/>
			)}
		</>
	);
});
