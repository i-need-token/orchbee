import { describe, expect, it } from 'vitest';

import { WorkbenchDockedOwnViews } from '../WorkbenchDockedOwnViews';

const AREA = 'area';
const view = (id: string) => ({ areaId: AREA, id, title: id });

describe('the views a docked row holds', () => {
	it('shows a view that joins the row, and the Area again once its Tabs are asked for', () => {
		const docked = new WorkbenchDockedOwnViews();
		docked.follow([view('note')]);
		expect(docked.holderOf('note')).toBe(AREA);
		expect(docked.shownIn(AREA)).toBe('note');

		docked.showArea(AREA);
		expect(docked.shownIn(AREA)).toBeNull();
		docked.showView('note');
		expect(docked.shownIn(AREA)).toBe('note');
	});

	it('gives way to what was in front before as the view in front leaves', () => {
		const docked = new WorkbenchDockedOwnViews();
		docked.follow([view('one')]);
		docked.follow([view('one'), view('two')]);
		docked.follow([view('one')]);
		expect(docked.shownIn(AREA)).toBe('one');

		docked.showArea(AREA);
		docked.follow([view('one'), view('two')]);
		expect(docked.shownIn(AREA)).toBe('two');
		docked.follow([view('one')]);
		expect(docked.shownIn(AREA)).toBeNull();

		docked.follow([]);
		expect(docked.of(AREA)).toBeNull();
	});

	it('keeps the place, the pin and the front of a view saved under another name', () => {
		const docked = new WorkbenchDockedOwnViews();
		docked.follow([view('one'), view('two')]);
		const row = docked.rowOf(AREA);
		row.own?.pin(['one'], true);
		row.keepOrder(['one', 'tab', 'two']);
		docked.showView('one');

		docked.follow([view('saved'), view('two')]);
		expect(row.read()).toMatchObject({
			front: 'own-views',
			ownViews: {
				shownId: 'saved',
				tabs: [
					{ id: 'saved', pinned: true },
					{ id: 'two', pinned: false },
				],
			},
			rowOrder: { kept: ['saved', 'tab', 'two'] },
		});
	});
});
