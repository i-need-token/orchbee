import { ProductIcon } from '@orchbee/ui/components';
import styles from './HorizontalContents.module.css';
import { type CSSProperties, type MouseEvent, type ReactNode, useRef } from 'react';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { type TabCloseSource } from '../../../../layout/tab-closing-mode';
import { calculateTabContainerZValue } from '../../../../layout/calculateTabContainerZValue';
import { rectRight } from '../../../../utils/rectRight';
import { requireDefined } from '../../../../utils/requireDefined';
import { isPlainPrimaryDoubleClick } from '../../../../utils/isPlainPrimaryDoubleClick';
import { calculateHorizontalTabGroupUnderlineBounds } from '../../../../layout/tab-group-style';
import { TAB_SURFACE_HORIZONTAL_INSET } from '../../../../layout/tab-style-views';
import { InsertionGhost } from './components/insertion-ghost/InsertionGhost';
import { TabStripControlButton } from './components/tab-strip-control-button/TabStripControlButton';
import {
	calculateHorizontalDragPresentation,
	calculateHorizontalTabStripTrailingEdge,
	GROUP_COLORS,
	joinClassNames,
	tabIsApparentlyActive,
} from '../../../../utils/tab-strip-internals';
import { TabButton } from '../tab-button/TabButton';
import { tabButtonContext } from '../tab-button/utils/tabButtonContext';
import { GroupHeader } from '../group-header/GroupHeader';
import { useTabStripMessages } from '../../../../hooks/useTabStripMessages';
import type { TabStripViewModel } from '../../../../types/tab-strip-view-model';
import {
	HORIZONTAL_CONTROL_GAP,
	HORIZONTAL_CONTROLS_END_SPACE,
	LAYOUT_CONSTANTS,
	NEW_TAB_SPLIT_BUTTON_WIDTH,
} from '../../../../layout/layout-constants';
import { horizontalControlsWidth } from '../../../../layout/horizontalControlsWidth';
import { DEFAULT_TAB_STYLE_METRICS } from '../../../../layout/tab-style-metrics';
import { tabCollectionEaseOut } from '../../../../layout/tab-collection-animating-layout-manager';
import {
	clampDraggedViewPosition,
	getAnimatedDraggedViewPosition,
} from '../../../../dragging/dragged-tabs-container-layout';

export function HorizontalContents({
	horizontalLeadingActions,
	horizontalTrailingActions,
	view,
}: {
	readonly horizontalLeadingActions: ReactNode;
	readonly horizontalTrailingActions: ReactNode;
	readonly view: TabStripViewModel;
}): ReactNode {
	return (
		<div className={styles['ct-horizontal-contents']}>
			{horizontalLeadingActions === null ? null : (
				<div className={styles['ct-horizontal-leading-actions']} data-horizontal-leading-actions=''>
					{horizontalLeadingActions}
				</div>
			)}
			<HorizontalTrack view={view} />
			{horizontalTrailingActions === null ? null : (
				<div
					className={styles['ct-horizontal-trailing-actions']}
					data-horizontal-trailing-actions=''
				>
					{horizontalTrailingActions}
				</div>
			)}
		</div>
	);
}

function HorizontalTrack({ view }: { readonly view: TabStripViewModel }): ReactNode {
	const messages = useTabStripMessages();
	const {
		actions,
		activeTabStandsOut,
		identityIcons,
		orientation,
		statusAdornments,
		titleMarks,
		unsavedTabIds,
		carriedTabIds,
		previewTabIds,
		onKeepPreviewTab,
		showGroupHoverCards,
		showTabHoverCards,
		showNewTabButton,
		horizontalFrameCondensed,
		touchUi,
		tabStripDeclutter,
		snapshot,
		size,
		horizontalTrackRef,
		horizontalScrollOffset,
		horizontalClipWidth,
		horizontalGoesOnAfter,
		horizontalGlides,
		horizontalGoesOnBefore,
		insertionBounds,
		insertionGap,
		items,
		horizontalAnimationRuntimeRef,
		menu,
		setMenu,
		hover,
		drag,
		openGroupEditor,
		requestCloseTabs,
		expandedHeaderDragGroupId,
		horizontalLayout,
		clearHover,
		onTabMouseEnter,
		onGroupMouseEnter,
		onTabPointerDown,
		onGroupPointerDown,
		toggleGroupFromHeader,
		onGroupKeyDown,
		onTabKeyDown,
		onTabKeyUp,
		rovingFocusKey,
		addTab,
		newTabMenuAvailable,
		finishHorizontalDragSettle,
		paintedHorizontalBounds,
		settleTargetLeft,
	} = view;
	const newTabCreationEnabled =
		actions.getCreationAvailability({ groupId: null, kind: 'new-tab' }).kind === 'enabled';
	const newTabMenuShown = showNewTabButton && newTabMenuAvailable;
	const newTabMenuOpen = menu?.kind === 'new-tab';
	// A press on the menu button while its menu is open closes the menu, so its click opens nothing.
	const newTabMenuOpenAtPress = useRef(false);
	const openNewTabMenu = (event: MouseEvent<HTMLButtonElement>) => {
		if (newTabCreationEnabled && newTabMenuAvailable) {
			setMenu({ kind: 'new-tab', x: event.clientX, y: event.clientY });
		}
	};
	const selectionStandsOut = activeTabStandsOut || snapshot.selectedTabIds.size > 1;
	// Stable handlers keep a memoized Tab button from rendering again for every strip render.
	const closeTabFromButton = useMemoizedFn(
		(event: MouseEvent, id: string, source: TabCloseSource) => {
			event.stopPropagation();
			requestCloseTabs([id], source);
		},
	);
	const openTabContextMenu = useMemoizedFn((event: MouseEvent, id: string) => {
		setMenu({ kind: 'tab', id, x: event.clientX, y: event.clientY });
	});
	const hoveredTabId = hover?.kind === 'tab' ? hover.id : null;

	const idealTrailingBounds = horizontalLayout?.bounds.at(-1);
	const paintedTrailingBounds = paintedHorizontalBounds(items.length - 1);
	const dragPresentation =
		drag?.started === true
			? calculateHorizontalDragPresentation({ drag, snapshot, settleTargetLeft })
			: null;
	const dragStartAnimationValue = tabCollectionEaseOut(drag?.dragStartAnimationProgress ?? 1);
	const renderedDraggedViews =
		dragPresentation && drag
			? dragPresentation.views.map((draggedView) => {
					const position = getAnimatedDraggedViewPosition({
						axes: 'both',
						draggingBounds: {
							x: dragPresentation.left,
							y: drag.dragAreaBounds.top,
							width: dragPresentation.width,
							height: LAYOUT_CONSTANTS.tabStripHeight,
						},
						targetOffset: { x: draggedView.x, y: draggedView.y },
						animationStartOffset: { x: draggedView.initialOffsetX, y: 0 },
						animationValue: dragStartAnimationValue,
					});
					const clamped = clampDraggedViewPosition(
						position,
						{ width: draggedView.width, height: draggedView.height },
						{
							x: drag.dragAreaBounds.left,
							y: drag.dragAreaBounds.top,
							width: drag.dragAreaBounds.width,
							height: drag.dragAreaBounds.height,
						},
					);
					return {
						...draggedView,
						x: clamped.x - dragPresentation.left,
						y: clamped.y - drag.dragAreaBounds.top,
					};
				})
			: [];
	const draggedViewById = new Map(
		renderedDraggedViews.map((draggedView) => [draggedView.id, draggedView]),
	);
	const tabById = new Map(snapshot.tabs.map((tab) => [tab.id, tab]));
	const originalGroupByTabId = new Map(
		drag?.restoreState.tabs.map((tab) => [tab.id, tab.group]) ?? [],
	);
	const draggedGroupUnderlines =
		dragPresentation === null
			? []
			: snapshot.groups.flatMap((draggedGroup) => {
					const groupViews = renderedDraggedViews.filter((draggedView) =>
						draggedView.kind === 'group'
							? draggedView.id === `group:${draggedGroup.id}`
							: originalGroupByTabId.get(draggedView.id) === draggedGroup.id &&
								tabById.get(draggedView.id)?.group === draggedGroup.id,
					);
					if (groupViews.length === 0) return [];
					const leading = groupViews.reduce((result, candidate) =>
						candidate.x < result.x ? candidate : result,
					);
					const trailing = groupViews.reduce((result, candidate) =>
						candidate.x + candidate.width > result.x + result.width ? candidate : result,
					);
					const leadingTab = leading.kind === 'tab' ? tabById.get(leading.id) : null;
					const trailingTab = trailing.kind === 'tab' ? tabById.get(trailing.id) : null;
					const naturalUnderlineLeft =
						leading.x +
						(leadingTab && tabIsApparentlyActive(leadingTab, snapshot)
							? TAB_SURFACE_HORIZONTAL_INSET
							: 18);
					const naturalUnderlineRight =
						trailing.x +
						trailing.width +
						(trailingTab && tabIsApparentlyActive(trailingTab, snapshot)
							? -TAB_SURFACE_HORIZONTAL_INSET
							: -18);
					const tabDragged = groupViews.some((candidate) => candidate.kind === 'tab');
					if (!tabDragged) return [];
					return [
						{
							group: draggedGroup,
							x: naturalUnderlineLeft,
							width: Math.max(0, naturalUnderlineRight - naturalUnderlineLeft),
						},
					];
				});
	// Chromium keeps the ideal strip width as the preferred-width floor during
	// a drag. The drag context can expand that width to the right, but moving the
	// logical last tab left cannot pull the new-tab button inward.
	const newTabButtonTrailingEdge = calculateHorizontalTabStripTrailingEdge({
		idealTrailingEdge:
			(idealTrailingBounds?.x ?? 0) + (idealTrailingBounds?.width ?? 0) - horizontalScrollOffset,
		paintedTrailingEdge:
			Math.max(
				(paintedTrailingBounds?.x ?? 0) + (paintedTrailingBounds?.width ?? 0),
				insertionBounds === null ? 0 : rectRight(insertionBounds),
			) - horizontalScrollOffset,
		dragTrailingEdge:
			dragPresentation && drag
				? dragPresentation.left - drag.dragAreaBounds.left + dragPresentation.width
				: null,
	});

	const newTabButtonStart = Math.min(
		newTabButtonTrailingEdge + HORIZONTAL_CONTROL_GAP,
		Math.max(
			0,
			size.width -
				HORIZONTAL_CONTROLS_END_SPACE -
				horizontalControlsWidth({ newTabButton: showNewTabButton, newTabMenu: newTabMenuShown }),
		),
	);

	return (
		<div
			ref={horizontalTrackRef}
			className={styles['ct-horizontal-track']}
			data-horizontal-track=''
			data-source-layout=''
			onDoubleClick={(event) => {
				// Only the strip's own blank space: Tabs, groups and the New Tab control keep
				// theirs. A strip without the New Tab button leaves the blank's double click to its
				// host, as a pop-up's row that starts something else there.
				if (
					event.target !== event.currentTarget ||
					!isPlainPrimaryDoubleClick(event) ||
					!showNewTabButton ||
					!newTabCreationEnabled
				) {
					return;
				}
				addTab();
			}}
		>
			{dragPresentation && drag ? (
				<div
					className={styles['ct-horizontal-drag-context']}
					data-horizontal-drag-context=''
					data-layout='horizontal'
					data-settling={drag.settling || undefined}
					onTransitionEnd={(event) => {
						if (
							!drag.settling ||
							event.currentTarget !== event.target ||
							(event.propertyName !== 'left' && event.propertyName !== 'width')
						)
							return;
						finishHorizontalDragSettle();
					}}
					style={
						{
							'--ob-comp-tab-strip-inline-start': `${dragPresentation.left}px`,
							'--ob-comp-tab-strip-block-start': `${drag.dragAreaBounds.top}px`,
							'--ob-comp-tab-strip-inline-size': `${dragPresentation.width}px`,
							'--ob-comp-tab-strip-block-size': `${LAYOUT_CONSTANTS.tabStripHeight}px`,
							'--ob-comp-tab-strip-runtime-layer':
								draggedGroupUnderlines.length > 0
									? calculateTabContainerZValue({ kind: 'group-underline' })
									: calculateTabContainerZValue({
											kind: 'group-header',
											active: true,
										}),
						} satisfies CSSProperties
					}
					aria-hidden='true'
				>
					{draggedGroupUnderlines.map(({ group, x, width }) =>
						width > 0 ? (
							<span
								key={`underline-${group.id}`}
								className={styles['ct-horizontal-drag-underline']}
								data-drag-group-underline=''
								data-group-underline-id={group.id}
								style={
									{
										'--ob-comp-tab-strip-inline-start': `${x}px`,
										'--ob-comp-tab-strip-inline-size': `${width}px`,
										'--ob-comp-tab-strip-group-color': GROUP_COLORS[group.color],
									} satisfies CSSProperties
								}
							/>
						) : null,
					)}
				</div>
			) : null}
			{/* The items scroll inside a clip that, while they overflow, ends where the controls begin. */}
			<div
				className={styles['ct-horizontal-viewport']}
				data-horizontal-viewport=''
				data-overflowing={horizontalClipWidth !== null || undefined}
				// A drag carries its Tabs past the clip, where the fade would cut them off.
				data-goes-on-after={(horizontalGoesOnAfter && drag?.started !== true) || undefined}
				data-goes-on-before={(horizontalGoesOnBefore && drag?.started !== true) || undefined}
				style={
					{
						'--ob-comp-tab-strip-inline-size':
							horizontalClipWidth === null ? '100%' : `${horizontalClipWidth}px`,
					} satisfies CSSProperties
				}
			>
				<div
					className={styles['ct-horizontal-scroller']}
					data-glides={horizontalGlides || undefined}
					data-horizontal-scroller=''
					style={
						{
							'--ob-comp-tab-strip-inline-start': `${-horizontalScrollOffset}px`,
						} satisfies CSSProperties
					}
				>
					{insertionBounds === null || insertionGap?.ghost === undefined ? null : (
						<InsertionGhost
							bounds={insertionBounds}
							icon={insertionGap.ghost.icon}
							pinned={insertionGap.pinned}
							title={insertionGap.ghost.title}
						/>
					)}
					{snapshot.groups.map((group) => {
						const groupHeaderDragged =
							dragPresentation?.views.some(
								(candidate) => candidate.kind === 'group' && candidate.id === `group:${group.id}`,
							) === true;
						if (groupHeaderDragged) return null;
						const groupItemIndex = items.findIndex(
							(item) => item.type === 'group' && item.group.id === group.id,
						);
						const groupTabIndices = items
							.map((item, index) =>
								item.type === 'tab' && item.tab.group === group.id ? index : -1,
							)
							.filter((index) => index !== -1);
						if (
							!horizontalLayout ||
							groupItemIndex < 0 ||
							groupTabIndices.length === 0 ||
							(group.collapsed &&
								groupTabIndices.every(
									(index) =>
										!horizontalAnimationRuntimeRef.current?.getSlot(requireDefined(items[index]).id)
											?.animating &&
										(paintedHorizontalBounds(index)?.width ?? 0) <=
											DEFAULT_TAB_STYLE_METRICS.tabOverlap,
								))
						)
							return null;
						const start = paintedHorizontalBounds(groupItemIndex)?.x ?? 0;
						const last = paintedHorizontalBounds(requireDefined(groupTabIndices.at(-1)));
						if (!last) return null;
						const underline = calculateHorizontalTabGroupUnderlineBounds({
							leadingHeaderX: start,
							trailingTabX: last.x,
							trailingTabWidth: last.width,
						});
						return (
							<span
								key={group.id}
								className={styles['ct-group-underline']}
								data-group-underline-id={group.id}
								style={
									{
										'--ob-comp-tab-strip-inline-start': `${underline.x}px`,
										'--ob-comp-tab-strip-inline-size': `${underline.width}px`,
										'--ob-comp-tab-strip-runtime-layer': calculateTabContainerZValue({
											kind: 'group-underline',
										}),
										'--ob-comp-tab-strip-group-color': GROUP_COLORS[group.color],
									} satisfies CSSProperties
								}
							/>
						);
					})}
					{items.map((item, index) => {
						const bounds = paintedHorizontalBounds(index) ?? {
							x: 0,
							width: 0,
							y: 0,
							height: LAYOUT_CONSTANTS.tabStripHeight,
						};
						const draggedViewId = item.type === 'group' ? `group:${item.group.id}` : item.tab.id;
						const draggedView = draggedViewById.get(draggedViewId);
						const renderedBounds =
							draggedView && dragPresentation && drag
								? {
										x: dragPresentation.left + draggedView.x,
										y: drag.dragAreaBounds.top + draggedView.y,
										width: draggedView.width,
										height: draggedView.height,
									}
								: bounds;
						if (item.type === 'group') {
							const activeGroupHeader =
								item.group.collapsed &&
								snapshot.tabs.some(
									(tab) => tab.id === snapshot.activeTabId && tab.group === item.group.id,
								);
							return (
								<div
									key={item.id}
									className={joinClassNames(
										styles['ct-horizontal-item'],
										styles['ct-horizontal-group'],
									)}
									data-horizontal-item=''
									style={{
										'--ob-comp-tab-strip-inline-start': `${renderedBounds.x}px`,
										'--ob-comp-tab-strip-block-start': `${renderedBounds.y}px`,
										'--ob-comp-tab-strip-inline-size': `${renderedBounds.width}px`,
										'--ob-comp-tab-strip-runtime-layer': draggedView
											? calculateTabContainerZValue({ kind: 'group-header', active: true })
											: calculateTabContainerZValue({
													kind: 'group-header',
													active: activeGroupHeader,
												}),
									}}
									data-drag-source={Boolean(draggedView) || undefined}
									data-horizontal-drag-view={draggedView?.kind}
									data-source={draggedView?.id === dragPresentation?.sourceVisualId || undefined}
									data-compacting={
										(draggedView !== undefined &&
											(drag?.dragStartAnimationProgress ?? 1) < 1 &&
											draggedView.initialOffsetX !== 0) ||
										undefined
									}
									data-drag-settling={(Boolean(draggedView) && drag?.settling) || undefined}
									data-slot-animating={
										horizontalAnimationRuntimeRef.current?.getSlot(item.id)?.animating || undefined
									}
								>
									<GroupHeader
										group={item.group}
										tabs={snapshot.tabs.filter((tab) => tab.group === item.group.id)}
										activeTabId={
											draggedView && !dragPresentation?.compactGroupHeaderDrag
												? null
												: snapshot.activeTabId
										}
										orientation={orientation}
										collapsedStrip={false}
										onToggle={(source) => toggleGroupFromHeader(item.group.id, source)}
										onPointerDown={(event) => onGroupPointerDown(event, item.group)}
										onKeyDown={(event) => onGroupKeyDown(event, item.group.id)}
										onContextMenu={(event) => {
											openGroupEditor(item.group.id, event.clientX, event.clientY);
										}}
										onMouseEnter={(event) => onGroupMouseEnter(event, item.group.id)}
										onMouseLeave={clearHover}
										tabIndex={rovingFocusKey === `group:${item.group.id}` ? 0 : -1}
										showHoverCard={showGroupHoverCards}
										frameCondensed={horizontalFrameCondensed}
										dragging={Boolean(drag?.started || draggedView)}
									/>
								</div>
							);
						}
						const dragging = Boolean(drag?.started && drag.tabIds.includes(item.tab.id));
						const tabContext = tabButtonContext(item.tab, snapshot, hoveredTabId);
						const slotState = horizontalAnimationRuntimeRef.current?.getSlot(item.id);
						const hiddenByCollapsedGroup =
							Boolean(tabContext.group?.collapsed) &&
							item.tab.group !== expandedHeaderDragGroupId &&
							!slotState?.animating &&
							bounds.width <= DEFAULT_TAB_STYLE_METRICS.tabOverlap;
						const zIndex = dragging
							? calculateTabContainerZValue({ kind: 'group-header', active: true })
							: calculateTabContainerZValue({
									kind: 'tab',
									active: tabContext.active,
									selected: tabContext.selected,
									hovering: tabContext.hoveredByStrip,
									hoverAnimationValue: tabContext.hoveredByStrip ? 1 : 0,
								});
						return (
							<div
								key={item.id}
								className={styles['ct-horizontal-item']}
								data-horizontal-item=''
								style={{
									'--ob-comp-tab-strip-inline-start': `${renderedBounds.x}px`,
									'--ob-comp-tab-strip-block-start': `${renderedBounds.y}px`,
									'--ob-comp-tab-strip-inline-size': `${renderedBounds.width}px`,
									'--ob-comp-tab-strip-runtime-layer': zIndex,
								}}
								data-group-collapsed-hidden={(hiddenByCollapsedGroup && !draggedView) || undefined}
								aria-hidden={(hiddenByCollapsedGroup && !draggedView) || undefined}
								data-carried={carriedTabIds.has(item.tab.id) || undefined}
								data-drag-source={dragging || undefined}
								data-horizontal-drag-view={draggedView?.kind}
								data-source={draggedView?.id === dragPresentation?.sourceVisualId || undefined}
								data-compacting={
									(draggedView !== undefined &&
										(drag?.dragStartAnimationProgress ?? 1) < 1 &&
										draggedView.initialOffsetX !== 0) ||
									undefined
								}
								data-drag-settling={(Boolean(draggedView) && drag?.settling) || undefined}
							>
								<TabButton
									active={tabContext.active && activeTabStandsOut}
									selected={tabContext.selected && selectionStandsOut}
									group={tabContext.group}
									tabPositionIndex={tabContext.tabPositionIndex}
									tabCount={tabContext.tabCount}
									hoveredByStrip={tabContext.hoveredByStrip}
									hasPreviousTab={tabContext.hasPreviousTab}
									previousGroup={tabContext.previousGroup}
									previousActive={tabContext.previousActive}
									previousSelected={tabContext.previousSelected}
									previousTabHovered={tabContext.previousTabHovered}
									hasNextTab={tabContext.hasNextTab}
									nextGroup={tabContext.nextGroup}
									nextActive={tabContext.nextActive}
									nextSelected={tabContext.nextSelected}
									nextTabHovered={tabContext.nextTabHovered}
									identityIcon={identityIcons.get(item.tab.id)}
									tab={item.tab}
									statusAdornment={statusAdornments.get(item.tab.id)}
									titleMark={titleMarks.get(item.tab.id)}
									unsaved={unsavedTabIds.has(item.tab.id)}
									preview={previewTabIds.has(item.tab.id)}
									onKeepPreview={onKeepPreviewTab}
									width={renderedBounds.width}
									orientation={orientation}
									collapsed={false}
									onPointerDown={onTabPointerDown}
									onClose={closeTabFromButton}
									onContextMenu={openTabContextMenu}
									onMouseEnter={onTabMouseEnter}
									onMouseLeave={clearHover}
									onKeyDown={onTabKeyDown}
									onKeyUp={onTabKeyUp}
									tabIndex={rovingFocusKey === `tab:${item.tab.id}` ? 0 : -1}
									touchUi={touchUi}
									closeButtonAllowed
									declutterEnabled={tabStripDeclutter}
									titleTooltip={!showTabHoverCards}
									frameCondensed={horizontalFrameCondensed}
									dragging={dragging}
									slotGroup={slotState?.group}
									slotDragging={slotState?.dragging}
									slotAnimating={slotState?.animating}
									slotPinTransition={slotState?.pinTransition}
								/>
							</div>
						);
					})}
				</div>
			</div>
			{showNewTabButton ? (
				<TabStripControlButton
					variantClass='ct-new-tab'
					type='button'
					aria-label={messages.newTab}
					disabled={!newTabCreationEnabled}
					icon={<ProductIcon name='add' />}
					frameCondensed={horizontalFrameCondensed}
					tabIndex={0}
					onClick={addTab}
					onContextMenu={openNewTabMenu}
					inlineStart={newTabButtonStart}
				/>
			) : null}
			{newTabMenuShown ? (
				// Its menu is the one a secondary click on + opens, here below the button.
				<TabStripControlButton
					variantClass='ct-new-tab-menu'
					type='button'
					aria-label={messages.newTabMenu}
					aria-expanded={newTabMenuOpen}
					aria-haspopup='menu'
					disabled={!newTabCreationEnabled}
					icon={<ProductIcon name='chevron-down' />}
					frameCondensed={horizontalFrameCondensed}
					tabIndex={0}
					onPointerDown={() => {
						newTabMenuOpenAtPress.current = newTabMenuOpen;
					}}
					onClick={(event) => {
						const closing = newTabMenuOpenAtPress.current;
						newTabMenuOpenAtPress.current = false;
						if (closing) return;
						const bounds = event.currentTarget.getBoundingClientRect();
						event.currentTarget.dispatchEvent(
							new window.MouseEvent('contextmenu', {
								bubbles: true,
								cancelable: true,
								clientX: bounds.left,
								clientY: bounds.bottom,
							}),
						);
					}}
					onContextMenu={openNewTabMenu}
					inlineStart={newTabButtonStart + NEW_TAB_SPLIT_BUTTON_WIDTH}
				/>
			) : null}
		</div>
	);
}
