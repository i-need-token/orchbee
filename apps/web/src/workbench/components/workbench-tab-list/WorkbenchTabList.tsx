import type {
	ActionAvailability,
	ActionExecution,
	ActionRuntime,
	ActionScope,
} from '@orchbee/actions';
import { useOrchbeeIntl, workbenchMessages, workbenchTabMessages } from '@orchbee/i18n';
import {
	type TabModel,
	type TabStatusAdornment,
	type TabStripChangeCallback,
	type TabStripCloseCallback,
	TabStripNewTabMenu,
	type TabStripMessages,
	type TabStripNewTabSection,
	type TabStripNewTabRequest,
	type TabStripSelectCallback,
	type TabStripTabCreationIntent,
} from '@orchbee/tab-strip';
import {
	Button,
	ContextMenu,
	ContextMenuContent,
	ContextMenuTrigger,
	Kbd,
	ProductIcon,
} from '@orchbee/ui/components';
import { type KeyboardEvent, type ReactNode, useState, useSyncExternalStore } from 'react';

import type { PanelWorkspaceStore } from '../workbench-panel-workspace/model/PanelWorkspaceStore';
import { WorkbenchTabBar, type WorkbenchPreviewTab } from '../workbench-tab-bar/WorkbenchTabBar';
import { WorkbenchTabsButton } from '../workbench-tabs-button/WorkbenchTabsButton';
import { WorkbenchWorkspaceIcon } from '../workbench-workspace-icon/WorkbenchWorkspaceIcon';
import { useWorkbenchTabListChoice } from './hooks/useWorkbenchTabListChoice';
import styles from './WorkbenchTabList.module.css';

interface WorkbenchTabListProps {
	readonly actionRuntime: ActionRuntime;
	readonly focusRequest: number;
	readonly getTabCreationAvailability: (intent: TabStripTabCreationIntent) => ActionAvailability;
	readonly identityIcons?: ReadonlyMap<string, ReactNode> | undefined;
	/** The Area's Panels, whose focused Panel's file gives its Tab the file's icon. */
	readonly panelWorkspaceStore?: PanelWorkspaceStore | undefined;
	readonly newTabSections?: readonly TabStripNewTabSection[] | undefined;
	/** Absent while a configured command holds the chord. */
	readonly newTabShortcutLabel: string | undefined;
	readonly onClose: () => void;
	readonly onCloseTabs: TabStripCloseCallback;
	readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
	readonly onNewTab: ((request: TabStripNewTabRequest) => ActionExecution) | undefined;
	readonly onSelectTab?: TabStripSelectCallback | undefined;
	readonly onSetTabTitle: (tabId: string) => void;
	readonly onTabsChange: TabStripChangeCallback | undefined;
	/** Closed, the list stays mounted, hidden and inert, because the Tab Actions resolve through its strip. */
	readonly open: boolean;
	readonly parentActionScope: ActionScope;
	readonly statusAdornments?: ReadonlyMap<string, Readonly<TabStatusAdornment>> | undefined;
	/** The Workbench's own rows of a Tab's menu, such as Change machine. */
	readonly tabMenuItems?: ((tabId: string) => ReactNode) | undefined;
	/** The Workbench's own rows of a Tab Group's menu, such as Move group to. */
	readonly groupMenuItems?: ((groupId: string) => ReactNode) | undefined;
	readonly tabModel: TabModel;
	readonly tabStripMessages: TabStripMessages;
	readonly touch: boolean;
	/** The Tab whose file the next one opened for a look replaces, whose title is in italics. */
	readonly preview?: WorkbenchPreviewTab | undefined;
	/** The file contents with unsaved text, whose Tabs show the unsaved dot. */
	readonly unsavedContents?: ReadonlySet<string> | undefined;
	/** The current Workspace, whose icon leads its name. */
	readonly workspaceId: string | null;
	/** The current Workspace's name, which heads its Tabs. */
	readonly workspaceName: string | null;
}

/**
 * The mobile layout's Tab list (D21): New Tab first, as in the TUI, with ⌄ for the strip's New Tab menu,
 * then the Workspace's vertical Tab strip at the window's full width, with its order, pins, groups,
 * menus and drags. `Tabs 8` stays at the top end, pressed, and closes the list; choosing a row,
 * the current one included, or Esc closes it too.
 */
export function WorkbenchTabList({
	actionRuntime,
	focusRequest,
	getTabCreationAvailability,
	identityIcons,
	panelWorkspaceStore,
	newTabSections,
	newTabShortcutLabel,
	onClose,
	onCloseTabs,
	onKeyDown,
	onNewTab,
	onSelectTab,
	onSetTabTitle,
	onTabsChange,
	open,
	parentActionScope,
	preview,
	statusAdornments,
	tabMenuItems,
	groupMenuItems,
	tabModel,
	tabStripMessages,
	touch,
	unsavedContents,
	workspaceId,
	workspaceName,
}: WorkbenchTabListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const count = useSyncExternalStore(
		tabModel.subscribe,
		() => tabModel.getSnapshot().tabs.length,
		() => tabModel.getSnapshot().tabs.length,
	);
	const choice = useWorkbenchTabListChoice({ onChoose: onClose, open, selectTab: onSelectTab });
	const [newTabMenuOpen, setNewTabMenuOpen] = useState(false);
	const newTabAvailable =
		onNewTab !== undefined &&
		getTabCreationAvailability({ groupId: null, kind: 'new-tab' }).kind === 'enabled';
	const newTabMenuAvailable =
		newTabAvailable && (newTabSections ?? []).some((section) => section.choices.length > 0);
	// One choice is what New Tab's own press already does, so ⌄ needs two.
	const newTabMenuButton =
		newTabAvailable &&
		(newTabSections ?? []).reduce((total, section) => total + section.choices.length, 0) > 1;
	const title = intl.formatMessage(workbenchMessages.mobileTabs);
	const onListKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		onKeyDown(event);
		// Enter on the current row chooses it as a click does; the strip selects only another row.
		if (
			event.key !== 'Enter' ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey ||
			!(event.target instanceof Element)
		) {
			return;
		}
		const row = event.target.closest<HTMLElement>('[data-tab-id]');
		if (row !== null && row.dataset['tabId'] === tabModel.getSnapshot().activeTabId) onClose();
	};
	return (
		// A labelled section rather than a dialog: like the sidebar list, it keeps the Workbench's
		// keyboard regions, so its strip takes focus and Esc returns it to the terminal.
		<section
			aria-label={title}
			className={styles['root']}
			data-open={open || undefined}
			data-slot='workbench-tab-list'
			data-touch={touch || undefined}
			inert={!open}
			// A click on empty space keeps the keyboard in the list, where Esc closes it.
			tabIndex={-1}
			onKeyDown={onListKeyDown}
		>
			<div className={styles['band']} data-slot='workbench-tab-list-band'>
				<WorkbenchTabsButton
					count={count}
					label={intl.formatMessage(workbenchMessages.mobileTabsLabel, { count })}
					onToggle={onClose}
					open
					touch={touch}
					word={title}
				/>
				{/* A desktop window's own controls at the top end, where they draw over the page. */}
				<span className={styles['trailing']} data-slot='workbench-tab-list-trailing' />
			</div>
			{/* ⌄, a right click or a long press offers the strip's New Tab menu: how the Tab starts. */}
			<ContextMenu
				disabled={!newTabMenuAvailable}
				open={newTabMenuOpen}
				onOpenChange={(next) => {
					if (next) for (const section of newTabSections ?? []) section.onMenuOpen?.();
					setNewTabMenuOpen(next);
				}}
			>
				<ContextMenuTrigger
					className={styles['actions']}
					data-split={newTabMenuButton || undefined}
				>
					<Button
						aria-disabled={!newTabAvailable}
						className={styles['action']}
						data-slot='workbench-tab-list-new-tab'
						size='sm'
						variant='ghost'
						onClick={() => {
							// The release that ends a long press opens the menu, not a Tab.
							if (!newTabAvailable || newTabMenuOpen) return;
							onNewTab({ groupId: null, source: 'button' });
							onClose();
						}}
					>
						<span className={styles['icon']}>
							<ProductIcon name='add' />
						</span>
						<span className={styles['label']}>
							{intl.formatMessage(workbenchTabMessages.newTab)}
						</span>
						{newTabShortcutLabel === undefined ? null : (
							<Kbd className={styles['shortcut']}>{newTabShortcutLabel}</Kbd>
						)}
					</Button>
					{newTabMenuButton ? (
						<Button
							aria-expanded={newTabMenuOpen}
							aria-haspopup='menu'
							aria-label={tabStripMessages.newTabMenu}
							className={styles['menuButton']}
							data-slot='workbench-tab-list-new-tab-menu'
							size='sm'
							variant='ghost'
							onClick={(event) => {
								// The menu opens below ⌄, as the strip's ⌄ opens it.
								const bounds = event.currentTarget.getBoundingClientRect();
								event.currentTarget.dispatchEvent(
									new MouseEvent('contextmenu', {
										bubbles: true,
										cancelable: true,
										clientX: bounds.left,
										clientY: bounds.bottom,
									}),
								);
							}}
						>
							<ProductIcon name='chevron-down' />
						</Button>
					) : null}
				</ContextMenuTrigger>
				<ContextMenuContent aria-label={tabStripMessages.newTabMenu}>
					<TabStripNewTabMenu
						messages={tabStripMessages}
						sections={newTabSections}
						onChoose={(newTabChoice) => {
							newTabChoice.select();
							onClose();
						}}
					/>
				</ContextMenuContent>
			</ContextMenu>
			<div
				className={styles['list']}
				onPointerCancelCapture={choice.onPointerCancelCapture}
				onPointerDownCapture={choice.onPointerDownCapture}
				onPointerUpCapture={choice.onPointerUpCapture}
			>
				{workspaceName === null ? null : (
					<div className={styles['heading']}>
						{workspaceId === null ? null : <WorkbenchWorkspaceIcon workspaceId={workspaceId} />}
						<span className={styles['headingName']}>{workspaceName}</span>
					</div>
				)}
				<WorkbenchTabBar
					actionRuntime={actionRuntime}
					fill
					focusRequest={focusRequest}
					getTabCreationAvailability={getTabCreationAvailability}
					newTabSections={newTabSections}
					onCloseTabs={onCloseTabs}
					onDraggingChange={choice.onDraggingChange}
					onNewTerminal={onNewTab}
					onSelectTab={choice.onSelectTab}
					onSetTabTitle={onSetTabTitle}
					onTabsChange={onTabsChange}
					parentActionScope={parentActionScope}
					statusAdornments={statusAdornments}
					panelWorkspaceStore={panelWorkspaceStore}
					tabIdentityIcons={identityIcons}
					tabMenuItems={tabMenuItems}
					groupMenuItems={groupMenuItems}
					tabModel={tabModel}
					tabStripMessages={tabStripMessages}
					touchUi={touch}
					preview={preview}
					unsavedContents={unsavedContents}
				/>
			</div>
		</section>
	);
}
