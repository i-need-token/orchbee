import {
	findNewTabChoices,
	type TabStripNewTabChoice,
	type TabStripNewTabSection,
} from '@orchbee/tab-strip';

import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../types/workbench-action-menu';

function choiceCommand(choice: TabStripNewTabChoice): WorkbenchActionMenuCommand {
	return {
		detail: choice.note,
		icon: choice.icon,
		id: choice.id,
		kind: 'command',
		label: choice.label,
		onSelect: choice.select,
		...(choice.leadingMark === undefined ? {} : { leadingMark: choice.leadingMark }),
	};
}

/** The row at a section's end whose submenu lists the section's less used choices. */
function moreEntries(section: TabStripNewTabSection): readonly WorkbenchActionMenuEntry[] {
	const { id, more } = section;
	if (more === undefined) return [];
	const { icon, label, search } = more;
	const row = { icon, id: `${id}-more`, label };
	const groups = (query: string) => [
		{ commands: findNewTabChoices(section, query).map(choiceCommand), id },
	];
	return [
		search === undefined
			? { ...row, groups: groups(''), kind: 'submenu' }
			: {
					...row,
					emptyLabel: () => search.emptyLabel,
					groups,
					kind: 'search-submenu',
					searchLabel: search.label,
				},
	];
}

/** The New Tab menu's rows as its own button shows them, for a menu that it is a part of. */
export function newTabMenuEntries(
	sections: readonly TabStripNewTabSection[],
): readonly WorkbenchActionMenuEntry[] {
	return sections
		.filter((section) => section.choices.length > 0)
		.flatMap((section, index): readonly WorkbenchActionMenuEntry[] => {
			const { choices, id, label } = section;
			const rows: readonly WorkbenchActionMenuEntry[] = [
				{ accessibleLabel: label, commands: choices.map(choiceCommand), id, kind: 'group' },
				...moreEntries(section),
			];
			return index === 0 ? rows : [{ id: `${id}-separator`, kind: 'separator' }, ...rows];
		});
}
