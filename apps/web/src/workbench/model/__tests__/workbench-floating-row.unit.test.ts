import { TabModel } from '@orchbee/tab-strip';
import { describe, expect, it } from 'vitest';

import { NO_ROW_ORDER, orderFloatingRow } from '../workbench-floating-row';
import { WorkbenchFloatingRow } from '../WorkbenchFloatingRow';
import { WorkbenchFloatingWindows } from '../WorkbenchFloatingWindows';

const WORKSPACE = 'workspace';
const AREA = 'area';

const areaTab = (id: string) => ({ group: null, id, pinned: false });
const ownView = (id: string, pinned = false) => ({ id, pinned, title: id });
const kept = (...ids: readonly string[]) => ({ kept: ids, proposed: null });

/** A floating window with the Tabs `one` and `two` of its Area and these views only it holds. */
function floatingWindow(...ownIds: readonly string[]) {
	const area = new TabModel({
		activeTabId: 'one',
		groups: [],
		tabs: ['one', 'two'].map((id) => ({ ...areaTab(id), title: id })),
	});
	const windows = new WorkbenchFloatingWindows(new Map([[WORKSPACE, AREA]]));
	const holds = (shownId: string, ids: readonly string[]) => ({
		shownId,
		tabs: ids.map((id) => ownView(id)),
	});
	const [first] = ownIds;
	if (first !== undefined) windows.followOwnViews(WORKSPACE, 'open', holds(first, ownIds));
	const row = new WorkbenchFloatingRow({
		runtime: {
			getTerminalContext: () => ({ tabModel: area }) as never,
			subscribe: () => () => undefined,
		},
		showOwnView: () => undefined,
		windows,
		workspaceId: WORKSPACE,
	});
	return { area, holds, row, windows };
}

describe('the order of a floating window’s row', () => {
	it('leaves an own view behind the Tab it stood behind as the Session moves its Tabs', () => {
		const views = [ownView('note')];
		expect(
			orderFloatingRow([areaTab('two'), areaTab('one')], views, kept('one', 'note', 'two')),
		).toEqual(['two', 'one', 'note']);
		expect(
			orderFloatingRow([areaTab('two'), areaTab('three')], views, kept('one', 'note', 'two')),
		).toEqual(['note', 'two', 'three']);
	});

	it('puts new Tabs of either kind last', () => {
		expect(
			orderFloatingRow([areaTab('one'), areaTab('two')], [ownView('note')], NO_ROW_ORDER),
		).toEqual(['one', 'two', 'note']);
	});

	it('leads with what is pinned and keeps own views out of a Tab Group', () => {
		const top = { ...areaTab('top'), pinned: true };
		const grouped = ['one', 'two'].map((id) => ({ ...areaTab(id), group: 'group' }));
		expect(
			orderFloatingRow(
				[top, ...grouped],
				[ownView('plan', true), ownView('note')],
				kept('one', 'note', 'two', 'top', 'plan'),
			),
		).toEqual(['top', 'plan', 'one', 'two', 'note']);
	});

	it('takes the order a change asked for once the Session has made it', () => {
		const order = { kept: ['one', 'note', 'two'], proposed: ['two', 'note', 'one'] };
		const views = [ownView('note')];
		expect(orderFloatingRow([areaTab('one'), areaTab('two')], views, order)).toEqual(order.kept);
		expect(orderFloatingRow([areaTab('two'), areaTab('one')], views, order)).toEqual(
			order.proposed,
		);
	});
});

describe('the row of a floating window', () => {
	it('stays the same row while a Tab is only called something else, so a drag goes on', () => {
		const { area, row } = floatingWindow('note');
		const stop = row.subscribe(() => undefined);
		const model = row.getModel();
		area.updateTab('two', { title: 'working' });
		expect(row.getModel()).toBe(model);
		expect(model.getSnapshot().tabs.map(({ title }) => title)).toEqual(['one', 'working', 'note']);
		stop();
	});

	it('goes back to what was in front before an own view that closes', () => {
		const { holds, windows } = floatingWindow('first');
		windows.show(WORKSPACE, 'area');
		windows.followOwnViews(WORKSPACE, 'open', holds('second', ['first', 'second']));
		windows.renewOwnViews(WORKSPACE, holds('first', ['first']));
		expect(windows.of(WORKSPACE).front).toBe('area');

		windows.followOwnViews(WORKSPACE, 'open', holds('first', ['first']));
		windows.renewOwnViews(WORKSPACE, holds('second', ['first', 'second']));
		windows.renewOwnViews(WORKSPACE, holds('first', ['first']));
		expect(windows.of(WORKSPACE).front).toBe('own-views');
	});

	it('leaves a new file’s Tab in its place and in front as it is saved', () => {
		const { area, holds, windows } = floatingWindow('note', 'other');
		windows.keepRowOrder(WORKSPACE, ['one', 'note', 'two', 'other']);
		windows.renewOwnViews(WORKSPACE, holds('note.txt', ['note.txt', 'other']));
		const { front, ownViews, rowOrder } = windows.of(WORKSPACE);
		expect(front).toBe('own-views');
		expect(orderFloatingRow(area.getSnapshot().tabs, ownViews.tabs, rowOrder)).toEqual([
			'one',
			'note.txt',
			'two',
			'other',
		]);
	});
});
