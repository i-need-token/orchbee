import { expect, it } from 'vitest';

import type { TabStripNewTabChoice } from '../../types/tab-strip-options';
import { findNewTabChoices } from '../new-tab-choices';

it('finds every choice of a section by any of its names, and lists the less used ones unasked', () => {
	const choice = (label: string, ...otherNames: string[]): TabStripNewTabChoice => ({
		icon: 'agent',
		id: label,
		label,
		otherNames,
		select: () => undefined,
	});
	const section = {
		choices: [choice('Antigravity CLI', 'agy'), choice('Codex', 'codex')],
		id: 'agents',
		more: {
			choices: [choice('Amp', 'amp'), choice('Cursor', 'agent')],
			icon: 'agent' as const,
			label: 'More Agents',
		},
	};
	const found = (query: string) => findNewTabChoices(section, query).map(({ label }) => label);

	expect(found(' ')).toEqual(['Amp', 'Cursor']);
	expect(found(' AGY ')).toEqual(['Antigravity CLI']);
	expect(found('c')).toEqual(['Antigravity CLI', 'Codex', 'Cursor']);
	expect(found('zzz')).toEqual([]);
});
