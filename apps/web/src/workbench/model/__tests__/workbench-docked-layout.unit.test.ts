import { describe, expect, it } from 'vitest';

import { listDockedAreaContexts, type WorkbenchDockedArea } from '../../../project-workspace';
import { arrangeDockedAreas, findFileBarSplit } from '../workbench-docked-layout';

const FILE_BAR: WorkbenchDockedArea = { kind: 'file-bar' };

function area(terminalContextId: string): WorkbenchDockedArea {
	return { kind: 'tabs', terminalContextId };
}

function split(
	orientation: 'horizontal' | 'vertical',
	first: WorkbenchDockedArea,
	second: WorkbenchDockedArea,
): WorkbenchDockedArea {
	return { first, kind: 'split', orientation, ratio: 0.5, second, splitId: 'split' };
}

const beside = (first: WorkbenchDockedArea, second: WorkbenchDockedArea) =>
	split('horizontal', first, second);
const above = (first: WorkbenchDockedArea, second: WorkbenchDockedArea) =>
	split('vertical', first, second);

const TWO_AREAS = beside(beside(area('a'), area('b')), FILE_BAR);
const FILE_BAR_FIRST = beside(FILE_BAR, beside(area('a'), area('b')));
const THREE_AREAS = beside(beside(beside(area('a'), area('b')), area('c')), FILE_BAR);
const FILE_BAR_BETWEEN = beside(area('a'), beside(FILE_BAR, area('b')));
const FILE_BAR_ABOVE = beside(area('a'), above(FILE_BAR, area('b')));

/** The Areas a window shows of a layout, and the File Bar where it docks. */
function shows(
	layout: WorkbenchDockedArea,
	width: number,
	kept: string | null = 'a',
	height = 800,
): string {
	const { fileBarDocks, folded } = arrangeDockedAreas(layout, { height, width }, kept);
	const areas = listDockedAreaContexts(layout).filter((id) => !folded.has(id));
	return [...areas, ...(fileBarDocks ? ['file bar'] : [])].join(' ');
}

describe('arrangeDockedAreas', () => {
	it.each([
		['two Areas', TWO_AREAS, 1204, 'a b file bar'],
		['two Areas', TWO_AREAS, 1203, 'a b'],
		['two Areas', TWO_AREAS, 963, 'a b'],
		['two Areas', TWO_AREAS, 962, 'a file bar'],
		['two Areas', TWO_AREAS, 722, 'a file bar'],
		['two Areas', TWO_AREAS, 721, 'a'],
		['the File Bar first', FILE_BAR_FIRST, 1203, 'a b'],
		['the File Bar first', FILE_BAR_FIRST, 962, 'a file bar'],
		['three Areas', THREE_AREAS, 2168, 'a b c file bar'],
		['three Areas', THREE_AREAS, 2167, 'a b c'],
		['three Areas', THREE_AREAS, 1927, 'a b c'],
		['three Areas', THREE_AREAS, 1926, 'a b file bar'],
		['three Areas', THREE_AREAS, 1203, 'a b'],
		['three Areas', THREE_AREAS, 962, 'a file bar'],
		['the File Bar between two Areas', FILE_BAR_BETWEEN, 1445, 'a b file bar'],
		['the File Bar between two Areas', FILE_BAR_BETWEEN, 1444, 'a b'],
		['the File Bar between two Areas', FILE_BAR_BETWEEN, 962, 'a file bar'],
		['the File Bar between two Areas', FILE_BAR_BETWEEN, 721, 'a'],
		['the File Bar above an Area', FILE_BAR_ABOVE, 963, 'a b file bar'],
		['the File Bar above an Area', FILE_BAR_ABOVE, 962, 'a file bar'],
		['the File Bar above an Area', FILE_BAR_ABOVE, 721, 'a'],
	])(
		'puts the File Bar aside before an Area folds and docks it again beside what is left: %s at %i',
		(_name, layout, width, shown) => {
			expect(shows(layout, width)).toBe(shown);
		},
	);

	it('keeps the Area the keys act on, wherever the File Bar stands', () => {
		expect(shows(TWO_AREAS, 962, 'b')).toBe('b file bar');
		expect(shows(FILE_BAR_BETWEEN, 962, 'b')).toBe('b file bar');
	});

	it('folds an Area too low for both without putting a File Bar with room beside it aside', () => {
		const layout = beside(above(area('a'), area('b')), FILE_BAR);
		expect(shows(layout, 722, 'a', 481)).toBe('a b file bar');
		expect(shows(layout, 722, 'a', 480)).toBe('a file bar');
	});

	it('shows the whole layout until its room is measured', () => {
		expect(shows(TWO_AREAS, 0, 'a', 0)).toBe('a b file bar');
	});
});

describe('findFileBarSplit', () => {
	it('stands the File Bar beside the next Areas where those it stood beside fold', () => {
		const inPlace = findFileBarSplit(FILE_BAR_BETWEEN, new Set());
		expect(inPlace).toMatchObject({ neighbor: area('b'), side: 'left' });
		const folded = findFileBarSplit(FILE_BAR_BETWEEN, new Set(['b']));
		expect(folded).toMatchObject({ neighbor: area('a'), side: 'right' });
		expect(folded?.split).toBe(FILE_BAR_BETWEEN);
	});

	it('finds none where the File Bar stands above the only Area shown', () => {
		expect(findFileBarSplit(FILE_BAR_ABOVE, new Set(['a']))).toBeNull();
	});
});
