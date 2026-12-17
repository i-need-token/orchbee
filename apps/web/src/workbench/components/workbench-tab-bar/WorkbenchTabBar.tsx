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
import { memo, useState, type PointerEvent, type ReactNode, type SyntheticEvent } from 'react';

import { useWorkbenchTabIcons } from '../../hooks/useWorkbenchTabIcons';
import { useWorkbenchUnsavedTabs } from '../../hooks/useWorkbenchUnsavedTabs';
import type {
	WorkbenchActionMenuEntry,
	WorkbenchActionMenuGroup,
} from '../../types/workbench-action-menu';
import { NameDialog } from '../name-dialog/NameDialog';
import { WorkbenchActionContextMenuContent } from '../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { TabMoveMenu } from './components/tab-move-menu/TabMoveMenu';
import { TabRowAreaMenu } from './components/tab-row-area-menu/TabRowAreaMenu';
import { WorkbenchDropHint } from '../workbench-drop-hint/WorkbenchDropHint';
import type { PanelWorkspaceStore } from '../workbench-panel-workspace/model/PanelWorkspaceStore';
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

interface WorkbenchTabBarProps {
	readonly actionRuntime: ActionRuntime;
	/**
	 * The menu of a docked Area among several, which a ⋯ at the row's end and a right-click on the
	 * row's blank space open; absent for a Workspace's only docked Area of Tabs and a floating window.
	 */
	readonly areaMenu?: (() => readonly WorkbenchActionMenuEntry[]) | undefined;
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
	 * Whether the row is a floating window's title bar, which is no window drag region, leaves no
	 * place for the window's own controls and starts no new Tab.
	 */
	readonly floating?: boolean | undefined;
	/** The names of the Areas a narrow window folded, at the row's start after the Sidebar button's place. */
	readonly foldedAreas?: ReactNode;
	/** The keyboard's Move to menu of one of the row's Tabs, open below it; absent while closed. */
	readonly moveMenu?:
		| {
				readonly groups: readonly WorkbenchActionMenuGroup[];
				readonly onClose: () => void;
				readonly tabId: string;
		  }
		| undefined;
	readonly onDraggingChange?: ((dragging: boolean) => void) | undefined;
	/**
	 * Follows a press on the row's blank space, which a drag turns into moving its docked Area among
	 * several; absent, the press does nothing of its own.
	 */
	readonly onBlankPointerDown?: ((event: PointerEvent<HTMLElement>) => void) | undefined;
	/**
	 * Carries on a drag of a Tab, or of a Tab Group by its name, that left the row, and answers whether
	 * it does; absent, such a drag stays in the row.
	 */
	readonly onTabDragDetach?: ((detach: TabStripDragDetach) => boolean) | undefined;
	readonly onSelectTab?: TabStripSelectCallback | undefined;
	readonly onSetTabTitle: (tabId: string) => void;
	readonly onTabsChange: TabStripChangeCallback | undefined;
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
	readonly tabModel: TabModel;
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
}

export const WorkbenchTabBar = memo(function WorkbenchTabBar({
	actionRuntime,
	areaMenu,
	contentDrops,
	fill = false,
	floating = false,
	foldedAreas,
	newTabSections,
	onNewTerminal,
	onCloseTabs,
	onDraggingChange,
	onBlankPointerDown,
	onTabDragDetach,
	focusRequest,
	getTabCreationAvailability,
	moveMenu,
	onSelectTab,
	onSetTabTitle,
	onTabsChange,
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
}: WorkbenchTabBarProps): ReactNode {
	const groupName = useTabGroupNameDialog(tabModel);
	const identityIcons = useWorkbenchTabIcons(panelWorkspaceStore, tabIdentityIcons);
	const unsavedTabIds = useWorkbenchUnsavedTabs(panelWorkspaceStore, unsavedContents);
	const [root, setRoot] = useState<HTMLDivElement | null>(null);
	const drop = useWorkbenchTabRowDrop(root, contentDrops, terminalContextId, tabModel, fill);
	const orientation = fill ? TabStripOrientation.Vertical : TabStripOrientation.Horizontal;
	return (
		<>
			<div
				className={styles['root']}
				data-slot={floating ? 'workbench-floating-tab-bar' : 'workbench-tab-bar'}
				data-workbench-focus-region={floating ? undefined : 'tab-strip'}
				data-fill={fill || undefined}
				data-orientation={orientation}
				data-reserve-sidebar-toggle-space={reserveSidebarToggleSpace || undefined}
				data-title-bar={(titleBar && !floating) || undefined}
				onPointerDown={(event) => {
					if (onBlankSpace(event)) onBlankPointerDown?.(event);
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
					// The File Bar button's place, then a desktop window's own controls at the top end, where
					// they draw over the page.
					horizontalTrailingActions={
						floating ? null : (
							<>
								{areaMenu === undefined ? null : (
									<div className={styles['areaMenu']} data-slot='workbench-tab-bar-area-menu'>
										<TabRowAreaMenu entries={areaMenu} />
									</div>
								)}
								{reserveFileBarToggleSpace ? (
									<div
										className={styles['fileBarTogglePlace']}
										data-file-bar-toggle-place=''
										data-slot='workbench-tab-bar-file-bar-toggle-place'
									/>
								) : null}
								{reserveWindowControlsSpace ? (
									<div
										className={styles['trailingActions']}
										data-slot='workbench-tab-bar-trailing'
									/>
								) : null}
							</>
						)
					}
					horizontalLeadingActions={
						reserveSidebarToggleSpace || foldedAreas !== undefined ? (
							<>
								{reserveSidebarToggleSpace ? (
									<div
										className={styles['leadingActions']}
										data-sidebar-toggle-place=''
										data-slot='workbench-tab-bar-leading-actions'
									/>
								) : null}
								{foldedAreas}
							</>
						) : null
					}
					messages={tabStripMessages}
					model={tabModel}
					identityIcons={identityIcons}
					statusAdornments={statusAdornments}
					titleMarks={tabTitleMarks}
					unsavedTabIds={unsavedTabIds}
					onNewTab={onNewTerminal}
					onCloseTabs={onCloseTabs}
					onDraggingChange={onDraggingChange}
					onDragDetach={onTabDragDetach}
					getTabCreationAvailability={getTabCreationAvailability}
					onNameGroup={groupName.open}
					onSelectTab={onSelectTab}
					onSetTabTitle={onSetTabTitle}
					tabMenuItems={tabMenuItems}
					groupMenuItems={groupMenuItems}
					onTabsChange={onTabsChange}
					orientation={orientation}
					parentActionScope={parentActionScope}
					showGroupHoverCards={false}
					showHoverCardMemoryUsage={false}
					showHoverCardPreviews={false}
					showTabHoverCards={false}
					newTabSections={newTabSections}
					showNewTabButton={!fill && !floating}
					touchUi={touchUi}
					verticalFill={fill}
				/>
				{drop === null || (drop.kind === 'refused' && drop.hint === null) ? null : (
					<div
						aria-hidden='true'
						className={styles['contentDrop']}
						data-hint-start={(drop.kind === 'insert' && drop.hintAtStart) || undefined}
						data-insertion-only={drop.hint === null || undefined}
						data-refused={drop.kind === 'refused' || undefined}
					>
						{drop.kind === 'insert' && drop.inlineStart !== null ? (
							<span
								className={styles['contentDropLine']}
								style={{ '--ob-comp-workbench-tab-row-drop-inline-start': `${drop.inlineStart}px` }}
							/>
						) : null}
						{drop.hint === null ? null : <WorkbenchDropHint>{drop.hint}</WorkbenchDropHint>}
					</div>
				)}
			</div>
			{moveMenu === undefined || root === null ? null : (
				<TabMoveMenu
					groups={moveMenu.groups}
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
