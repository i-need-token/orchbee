import { expect, it } from 'vitest';

import type { WorkbenchShownLimits } from '../../../../../../../workbench-layout-storage';
import type { MachineLimits } from '../../../../../../types/workbench-limits';
import { limitAccounts, moveRailLimit, railLimits, shownLimitAccounts } from '../limit-accounts';

const NOW = Date.UTC(2026, 11, 31, 12);
const NOTHING_CHOSEN: WorkbenchShownLimits = { hidden: [], off: false, order: [], shown: [] };
/** More accounts told of today than the rail shows by itself, and one that nobody was told of. */
const TOLD = ['.codex', '.codex-a', '.codex-b', '.codex-c', '.codex-d'];
const MACHINE: MachineLimits = {
	machine: 'local',
	report: {
		accounts: [...TOLD, '.codex-new'].map((name) => ({ agent: 'codex', name })),
		asks: ['codex'],
		limits: TOLD.map((_, account) => ({
			account,
			at: NOW - account * 60_000,
			windows: [{ minutes: 10_080, reached: [], used: 2_000 }],
		})),
		version: '1',
	},
};

/** The rings from top to bottom, and what a person chooses by moving one of them. */
function rail(choice: WorkbenchShownLimits) {
	const accounts = limitAccounts([MACHINE], [], choice.order, NOW);
	const rings = railLimits(shownLimitAccounts(accounts, choice, NOW), true, choice.order);
	return {
		keys: rings.flatMap(({ keys: [key = ''] }) => key),
		move: (moved: string, before: string | null) =>
			moveRailLimit(accounts, choice, rings, moved, before),
	};
}

/** Moves every ring to every place, and from each of the orders this makes as often again. */
function moveAll(choice: WorkbenchShownLimits, times: number): void {
	const { keys, move } = rail(choice);
	for (const moved of keys) {
		const others = keys.filter((key) => key !== moved);
		for (const [place, before] of [...others, null].entries()) {
			const next = move(moved, before);
			const wanted = [...others.slice(0, place), moved, ...others.slice(place)];
			expect(rail(next).keys).toEqual(wanted);
			if (times > 1) moveAll(next, times - 1);
		}
	}
}

// A ring that was dragged to the end went, and an account that had none got one in its place.
it('changes nothing but the order of the rings when a person moves one', () => {
	expect(rail(NOTHING_CHOSEN).keys.length).toBeGreaterThan(2);
	moveAll(NOTHING_CHOSEN, 2);
});
