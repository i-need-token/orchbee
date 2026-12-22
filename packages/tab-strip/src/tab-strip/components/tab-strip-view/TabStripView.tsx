import styles from './TabStripView.module.css';
import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import { type ReactNode, useState } from 'react';
import { HoverCardUpdateType } from './components/hover-card/model/tab-hover-card-controller';
import { LAYOUT_CONSTANTS } from '../../layout/layout-constants';
import { TabStripContextMenu } from './components/tab-strip-context-menu/TabStripContextMenu';
import { DragGhost } from './components/drag-ghost/DragGhost';
import { HoverCard } from './components/hover-card/HoverCard';
import { HorizontalContents } from './components/horizontal-contents/HorizontalContents';
import { VerticalContents } from './components/vertical-contents/VerticalContents';
import type { TabStripViewModel } from '../../types/tab-strip-view-model';
import type { TabStripRovingItem } from '../../accessibility/tab-strip-roving-focus';

// TabContainerImpl::AnimateViewTo uses the configured rich-animation duration.

/** A press on these belongs to a Tab, a group or a control, never to the strip's blank space. */
const NOT_BLANK = '[role="tab"], button, input, [data-tab-id], [data-group-id]';

/** Whether a press lands on the strip's blank space. */
function onBlankSpace(target: EventTarget | null): boolean {
	return target instanceof Element && target.closest(NOT_BLANK) === null;
}

export function TabStripView({
	blankContextMenu,
	horizontalLeadingActions,
	horizontalTrailingActions,
	view,
}: {
	readonly blankContextMenu: (() => ReactNode) | undefined;
	readonly horizontalLeadingActions: ReactNode;
	readonly horizontalTrailingActions: ReactNode;
	readonly view: TabStripViewModel;
}): ReactNode {
	const {
		actions,
		identityIcons,
		statusAdornments,
		titleMarks,
		unsavedTabIds,
		previewTabIds,
		onKeepPreviewTab,
		orientation,
		marked,
		naturalInlineSize,
		verticalCollapsed,
		showHoverCardPreviews,
		showHoverCardMemoryUsage,
		showGroupHoverCards,
		showTabHoverCards,
		showNewTabButton,
		touchUi,
		verticalFill,
		onTabKeyboardFocusChanged,
		onRovingFocusChanged,
		revealRovingItem,
		onRovingFocusExited,
		rovingFocusKey,
		onSetTabTitle,
		offersTabTitle,
		tabMenuItems,
		groupMenuItems,
		onNameGroup,
		offerGroups,
		newTabSections,
		newTabMenuAvailable,
		ariaLabel,
		snapshot,
		verticalTabCountTransitionSuppressed,
		horizontal,
		stripRef,
		size,
		menu,
		setMenu,
		hover,
		drag,
		tabClosingMode,
		announcement,
		groupEditorTracker,
		openGroupEditor,
		hoverCardSnapshot,
		thumbnailSnapshot,
		requestCloseTabs,
		clearHover,
		updateHoverForElement,
		onTabMouseEnter,
		onGroupMouseEnter,
		onTabPointerDown,
		onGroupPointerDown,
		repositionDragAfterScroll,
		toggleGroupFromHeader,
		onGroupKeyDown,
		onTabKeyDown,
		onTabKeyUp,
		addTab,
	} = view;
	const closeMenu = () => {
		setMenu(null);
	};
	// The host's menu for the strip's blank space, which the strip's own trigger opens there.
	const [blankMenuOpen, setBlankMenuOpen] = useState(false);
	const blankMenu = blankMenuOpen ? (blankContextMenu?.() ?? null) : null;
	const openGroupEditorFromControl = (id: string, x: number, y: number) => {
		openGroupEditor(id, x, y);
		const groupRegion = Array.from(
			stripRef.current?.querySelectorAll<HTMLElement>('[data-tab-strip-group]') ?? [],
		).find((candidate) => candidate.dataset['groupId'] === id);
		groupRegion?.dispatchEvent(
			new MouseEvent('contextmenu', {
				bubbles: true,
				cancelable: true,
				clientX: x,
				clientY: y,
			}),
		);
	};

	const fill = !horizontal && verticalFill;

	return (
		<ContextMenu
			open={menu !== null || blankMenu !== null}
			onOpenChange={(open, { event }) => {
				if (!open) {
					closeMenu();
					setBlankMenuOpen(false);
					return;
				}
				// A Tab, a group or a control opens its own menu; the blank space, the host's.
				const blank = blankContextMenu !== undefined && onBlankSpace(event.target);
				if (blank) closeMenu();
				setBlankMenuOpen(blank);
			}}
		>
			<ContextMenuTrigger
				ref={stripRef}
				className={styles['ct-tab-strip']}
				role='tablist'
				aria-label={ariaLabel}
				aria-orientation={horizontal ? 'horizontal' : 'vertical'}
				data-ct-root=''
				data-orientation={orientation}
				data-touch-ui={touchUi || undefined}
				data-fill={fill || undefined}
				data-fit={naturalInlineSize === null ? undefined : 'content'}
				data-marked={marked || undefined}
				data-collapsed={verticalCollapsed || undefined}
				data-hover-card-waiting={hoverCardSnapshot.waitingToShow || undefined}
				data-dragging={(drag?.started && !drag.settling) || undefined}
				data-tab-closing-mode={tabClosingMode?.source}
				style={{
					'--ob-comp-tab-strip-natural-inline-size':
						naturalInlineSize === null ? undefined : `${naturalInlineSize}px`,
				}}
				onScrollCapture={() => {
					clearHover(HoverCardUpdateType.Event);
					if (menu?.kind === 'group' && groupEditorTracker.onContentsScrolled()) {
						setMenu(null);
					}
				}}
				onFocusCapture={(event) => {
					const target = event.target;
					const anchor =
						target instanceof Element
							? target.closest<HTMLElement>('[data-tab-id], [data-group-id]')
							: null;
					let key: TabStripRovingItem['key'] | null = null;
					if (anchor?.dataset['tabId']) key = `tab:${anchor.dataset['tabId']}`;
					else if (anchor?.dataset['groupId']) key = `group:${anchor.dataset['groupId']}`;
					onRovingFocusChanged(key);
					// What the keyboard reaches comes into a scrolled row. A press leaves the row still, so
					// the control it went down on stays under the pointer.
					if (key !== null && target instanceof Element && target.matches(':focus-visible')) {
						revealRovingItem(key);
					}
					if (anchor?.dataset['tabId']) onTabKeyboardFocusChanged?.(anchor.dataset['tabId']);
					if (anchor && event.currentTarget.contains(anchor)) {
						if (anchor.dataset['tabId'])
							updateHoverForElement(anchor, anchor.dataset['tabId'], HoverCardUpdateType.Focus);
						else if (anchor.dataset['groupId'] && showGroupHoverCards) {
							updateHoverForElement(
								anchor,
								anchor.dataset['groupId'],
								HoverCardUpdateType.Focus,
								'group',
							);
						}
					}
				}}
				onBlurCapture={(event) => {
					const target = event.target;
					const next = event.relatedTarget;
					if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
						onRovingFocusExited();
						onTabKeyboardFocusChanged?.(null);
					}
					const anchor =
						target instanceof Element
							? target.closest<HTMLElement>('[data-tab-id], [data-group-id]')
							: null;
					if (anchor && event.currentTarget.contains(anchor)) clearHover(HoverCardUpdateType.Focus);
				}}
			>
				{horizontal ? (
					<HorizontalContents
						horizontalLeadingActions={horizontalLeadingActions}
						horizontalTrailingActions={horizontalTrailingActions}
						view={view}
					/>
				) : (
					<VerticalContents
						identityIcons={identityIcons}
						snapshot={snapshot}
						statusAdornments={statusAdornments}
						titleMarks={titleMarks}
						unsavedTabIds={unsavedTabIds}
						previewTabIds={previewTabIds}
						onKeepPreviewTab={onKeepPreviewTab}
						tabCountTransitionSuppressed={verticalTabCountTransitionSuppressed}
						collapsed={verticalCollapsed}
						availableWidth={
							size.width ||
							(verticalCollapsed ? LAYOUT_CONSTANTS.verticalTabStripCollapsedWidth : 240)
						}
						drag={drag}
						requestCloseTabs={requestCloseTabs}
						onTabPointerDown={onTabPointerDown}
						onGroupPointerDown={onGroupPointerDown}
						onDragScrolled={repositionDragAfterScroll}
						toggleGroupFromHeader={toggleGroupFromHeader}
						onGroupKeyDown={onGroupKeyDown}
						onTabKeyDown={onTabKeyDown}
						onTabKeyUp={onTabKeyUp}
						rovingFocusKey={rovingFocusKey}
						onTabMouseEnter={onTabMouseEnter}
						onGroupMouseEnter={onGroupMouseEnter}
						showGroupHoverCards={showGroupHoverCards}
						showTabHoverCards={showTabHoverCards}
						clearHover={clearHover}
						setMenu={setMenu}
						onOpenGroupEditor={openGroupEditorFromControl}
						showNewTabButton={showNewTabButton}
						addTab={addTab}
						newTabCreationEnabled={
							actions.getCreationAvailability({ groupId: null, kind: 'new-tab' }).kind === 'enabled'
						}
						newTabMenuAvailable={newTabMenuAvailable}
						touchUi={touchUi}
						closeButtonAllowed
					/>
				)}
				{drag?.started && !horizontal ? (
					<DragGhost
						drag={drag}
						snapshot={snapshot}
						orientation={orientation}
						collapsed={verticalCollapsed}
						touchUi={touchUi}
						closeButtonAllowed
					/>
				) : null}
				{/* A full-width list leaves no room beside its rows for a card, and shows each title whole. */}
				{hover &&
				!fill &&
				hoverCardSnapshot.visible &&
				hoverCardSnapshot.targetId === `${hover.kind}:${hover.id}` &&
				!drag?.started &&
				!menu ? (
					<HoverCard
						hover={hover}
						snapshot={snapshot}
						showPreviews={showHoverCardPreviews}
						showMemoryUsage={showHoverCardMemoryUsage}
						transitioning={hoverCardSnapshot.transitioning}
						thumbnailSnapshot={thumbnailSnapshot}
					/>
				) : null}
				<span
					key={announcement.sequence}
					className={styles['ct-sr-only']}
					role='status'
					aria-live='polite'
					aria-atomic='true'
				>
					{announcement.text}
				</span>
			</ContextMenuTrigger>
			{blankMenu}
			{menu && blankMenu === null ? (
				<TabStripContextMenu
					actions={actions}
					state={menu}
					snapshot={snapshot}
					orientation={orientation}
					closeAllowed
					onSetTabTitle={onSetTabTitle}
					offersTabTitle={offersTabTitle}
					tabMenuItems={tabMenuItems}
					groupMenuItems={groupMenuItems}
					onNameGroup={onNameGroup}
					offerGroups={offerGroups}
					newTabSections={newTabSections}
					onClose={closeMenu}
				/>
			) : null}
		</ContextMenu>
	);
}
