import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	applyTabMove,
	applyTabSelection,
	describeTabDragRelease,
	TabModel,
	type TabStripChangeCallback,
	type TabStripCloseCallback,
	type TabStripSelectCallback,
} from '@orchbee/tab-strip';

import {
	arrangementOf,
	type WorkbenchOwnViewRowSource,
} from '../../../model/workbench-own-view-row';
import type { WorkbenchOwnViewRow } from '../../../model/WorkbenchOwnViewRow';
import type { WorkbenchOwnViewTabs } from '../../../types/workbench-own-view-tabs';

type RowChange = Parameters<TabStripChangeCallback>[1];
type RowTabs = ReturnType<TabModel['getSnapshot']>['tabs'];

/** What a row does with its Tabs; absent for a row without an Area. */
interface OwnViewRowCallbacks {
	readonly onCloseTabs: TabStripCloseCallback | undefined;
	readonly onSelectTab: TabStripSelectCallback | undefined;
	readonly onTabsChange: TabStripChangeCallback | undefined;
}

interface UseOwnViewRowCallbacksOptions extends OwnViewRowCallbacks {
	/** The row's Tabs that show views this window alone holds. */
	readonly ownIds: ReadonlySet<string>;
	readonly ownViewTabs: WorkbenchOwnViewTabs | null;
	readonly row: WorkbenchOwnViewRow;
	/** The row as its window keeps it: the floating window's, or a docked Area's. */
	readonly source: WorkbenchOwnViewRowSource;
}

const NOTHING_TO_DO: ActionResult<void> = { kind: 'unchanged' };

/** The Tabs a change of their places takes along. */
function movedTabs(change: RowChange): readonly string[] {
	if ('tabIds' in change) return change.tabIds;
	return 'tabId' in change ? [change.tabId] : [];
}

/** The Tab at the place of the shown one once these close; null where that one stays. */
function atPlaceOfClosed(model: TabModel, tabIds: readonly string[]): string | null {
	const { activeTabId, groups, tabs } = model.getSnapshot();
	if (activeTabId === null || !tabIds.includes(activeTabId)) return null;
	const left = new TabModel({ activeTabId, groups, tabs });
	left.closeTabs(tabIds);
	return left.getSnapshot().activeTabId;
}

/** The row's Tabs as a change of their places leaves them; null for a change of anything else. */
function arrangedBy(
	model: TabModel,
	change: RowChange,
	ownIds: ReadonlySet<string>,
): RowTabs | null {
	const { activeTabId, groups, tabs } = model.getSnapshot();
	// The strip shows what a drag leaves already.
	if (change.kind === 'tabs-dragged') return tabs;
	// An own view stands in no group, so it steps past each as past a folded one.
	const passesGroups = change.kind === 'tab-moved' && ownIds.has(change.tabId);
	const next = new TabModel({
		activeTabId,
		groups: passesGroups ? groups.map((group) => ({ ...group, collapsed: true })) : groups,
		tabs,
	});
	switch (change.kind) {
		case 'group-moved':
			next.shiftGroupRelative(change.groupId, change.direction);
			break;
		case 'tab-moved':
			applyTabMove(next, change);
			break;
		case 'tabs-pinned-set':
			next.setTabsPinned(change.tabIds, change.pinned);
			break;
		default:
			return null;
	}
	return next.getSnapshot().tabs;
}

/**
 * What a row does with its Tabs where views this window alone holds stand among those of its Area, in
 * the floating window or over a docked Area: the Session hears of its own Tabs alone, in the words of
 * a row that holds just them, and this window arranges, pins and closes its views itself. A row
 * without such views does what its Area's does.
 */
export function useOwnViewRowCallbacks({
	onCloseTabs,
	onSelectTab,
	onTabsChange,
	ownIds,
	ownViewTabs,
	row,
	source,
}: UseOwnViewRowCallbacksOptions): OwnViewRowCallbacks {
	const inArea = (tabIds: readonly string[]) => tabIds.filter((id) => !ownIds.has(id));
	const own = (tabIds: readonly string[]) => tabIds.filter((id) => ownIds.has(id));

	const select = useMemoizedFn<
		void,
		Parameters<TabStripSelectCallback>,
		ReturnType<TabStripSelectCallback>
	>((context, input) => {
		if (ownIds.size === 0) return onSelectTab?.(context, input) ?? NOTHING_TO_DO;
		return row.hold(() => {
			const model = row.getModel();
			applyTabSelection(model, input);
			const { activeTabId, selectedTabIds } = model.getSnapshot();
			if (activeTabId === null) return NOTHING_TO_DO;
			if (ownIds.has(activeTabId)) {
				return ownViewTabs?.select(context, activeTabId) ?? NOTHING_TO_DO;
			}
			const chosen = onSelectTab?.(context, { mode: 'replace', tabId: activeTabId });
			const together = inArea([...selectedTabIds]);
			if (together.length > 1) {
				row.getArea()?.setSelection(together, activeTabId, { expandGroups: false });
			}
			source.showArea();
			return chosen ?? NOTHING_TO_DO;
		});
	});

	/**
	 * Tells who keeps the own views' order and pins what the change does to them: the row itself, else
	 * the list they come from.
	 */
	const arrangeOwn = (context: ActionExecutionContext, change: RowChange, after: RowTabs): void => {
		const moved = own(movedTabs(change));
		if (moved.length === 0) return;
		if (change.kind === 'tabs-pinned-set') {
			if (source.own !== undefined) source.own.pin(moved, change.pinned);
			else void ownViewTabs?.setPinned(context, moved, change.pinned);
			return;
		}
		const order = own(after.map(({ id }) => id));
		const before = source.read().ownViews.tabs;
		if (order.every((id, index) => id === before[index]?.id)) return;
		if (source.own !== undefined) {
			source.own.order(order);
			return;
		}
		const last = order.map((id) => moved.includes(id)).lastIndexOf(true);
		void ownViewTabs?.move(context, moved, order[last + 1] ?? null);
	};
	/** What the change asks of the Area's Session; null where its Tabs stay as they are. */
	const changeInArea = (change: RowChange, after: RowTabs): RowChange | null => {
		const tabs = row.getArea()?.getSnapshot().tabs ?? [];
		const left = after.filter(({ id }) => !ownIds.has(id));
		if (change.kind === 'tabs-dragged') {
			return describeTabDragRelease({ tabs }, { tabs: left }, inArea(change.tabIds));
		}
		if (arrangementOf(left) === arrangementOf(tabs)) return null;
		return 'tabIds' in change ? { ...change, tabIds: inArea(change.tabIds) } : change;
	};
	const change = useMemoizedFn<
		void,
		Parameters<TabStripChangeCallback>,
		ReturnType<TabStripChangeCallback>
	>((context, asked) => {
		const ask = (inAreaAsked: RowChange) => onTabsChange?.(context, inAreaAsked) ?? NOTHING_TO_DO;
		if (ownIds.size === 0) return ask(asked);
		const model = row.getModel();
		const after = arrangedBy(model, asked, ownIds);
		if (after === null) {
			return ask('tabIds' in asked ? { ...asked, tabIds: inArea(asked.tabIds) } : asked);
		}
		const stays = arrangementOf(after) === arrangementOf(model.getSnapshot().tabs);
		if (stays && asked.kind !== 'tabs-dragged') return NOTHING_TO_DO;
		return row.hold(() => {
			const order = after.map(({ id }) => id);
			const areaChange = changeInArea(asked, after);
			arrangeOwn(context, asked, after);
			if (areaChange !== null) return row.propose(order, () => ask(areaChange));
			source.keepOrder(order);
			context.markCommitted();
			return { kind: 'completed' };
		});
	});

	const close = useMemoizedFn<
		void,
		Parameters<TabStripCloseCallback>,
		ReturnType<TabStripCloseCallback>
	>((context, request) => {
		if (ownIds.size === 0 || ownViewTabs === null) {
			return onCloseTabs?.(context, request) ?? NOTHING_TO_DO;
		}
		const closing = own(request.tabIds);
		const rest = inArea(request.tabIds);
		// A close with the pointer shows the Tab at the closed one's place, of either kind, and any other
		// what was shown before. Among its own Tabs the Area does so itself.
		const next =
			context.source === 'pointer' ? atPlaceOfClosed(row.getModel(), request.tabIds) : null;
		let left = false;
		const leave = (): void => {
			if (left) return;
			left = true;
			if (next !== null && ownIds.has(next)) ownViewTabs.show(next);
			else if (next !== null && closing.length > 0) {
				row.getArea()?.setSelection([next], next, { expandGroups: false });
				source.showArea();
			}
			request.markLeft?.();
		};
		const closeRest = () =>
			onCloseTabs?.(context, { ...request, markLeft: leave, tabIds: rest }) ?? NOTHING_TO_DO;
		if (closing.length === 0) return closeRest();
		const closed = row.hold(() => {
			const answer = ownViewTabs.close(context, closing);
			const { tabs } = source.read().ownViews;
			// A question about unsaved text leaves the Tab where it is meanwhile.
			if (!tabs.some(({ id }) => closing.includes(id))) leave();
			return answer;
		});
		return Promise.resolve(closed).then((result) => {
			if (result.kind !== 'completed') return result;
			leave();
			return rest.length === 0 ? result : closeRest();
		});
	});

	return { onCloseTabs: close, onSelectTab: select, onTabsChange: change };
}
