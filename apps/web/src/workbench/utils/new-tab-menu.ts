import { workbenchTabMessages, type useOrchbeeIntl } from '@orchbee/i18n';
import type { TabStripNewTabChoice, TabStripNewTabSection } from '@orchbee/tab-strip';

import type {
	WorkbenchActionMenuCatalog,
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../types/workbench-action-menu';

type Intl = ReturnType<typeof useOrchbeeIntl>;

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

/** The New Tab menu's choices as one catalog under a search field. */
export function newTabCatalog(
	sections: readonly TabStripNewTabSection[],
	intl: Intl,
): WorkbenchActionMenuCatalog {
	return {
		emptyLabel: () => intl.formatMessage(workbenchTabMessages.newTabMenuNoMatch),
		groups: (query) => {
			// As the New Tab menu matches its choices: by name, ignoring case.
			const needle = query.trim().toLocaleLowerCase();
			return sections.map((section) => ({
				commands: section.choices
					.filter((choice) => choice.label.toLocaleLowerCase().includes(needle))
					.map(choiceCommand),
				id: section.id,
				label: section.label,
			}));
		},
		searchLabel: intl.formatMessage(workbenchTabMessages.newTabMenuSearch),
	};
}

/**
 * A catalog that a menu opened with, for as long as it is open: what `now` lists more of in the last
 * group, as an Agent that a lookup found since, joins its end, and no row moves under the pointer.
 */
export function withLaterChoices(
	opened: WorkbenchActionMenuCatalog,
	now: WorkbenchActionMenuCatalog,
): WorkbenchActionMenuCatalog {
	const known = new Set(
		opened.groups('').flatMap((group) => group.commands.map((command) => command.id)),
	);
	return {
		...opened,
		groups: (query) => {
			const groups = opened.groups(query);
			const last = groups.at(-1);
			if (last === undefined) return groups;
			const listed = now.groups(query).find((group) => group.id === last.id)?.commands ?? [];
			const later = listed.filter((command) => !known.has(command.id));
			return [...groups.slice(0, -1), { ...last, commands: [...last.commands, ...later] }];
		},
	};
}

/** The New Tab menu's rows as its own button shows them, for a menu that it is a part of. */
export function newTabMenuEntries(
	sections: readonly TabStripNewTabSection[],
	intl: Intl,
): readonly WorkbenchActionMenuEntry[] {
	return sections
		.filter((section) => section.choices.length > 0)
		.flatMap((section, index): readonly WorkbenchActionMenuEntry[] => {
			const { choices, id, label, submenuIcon } = section;
			const rows: WorkbenchActionMenuEntry =
				submenuIcon === undefined || label === undefined
					? { commands: choices.map(choiceCommand), id, kind: 'group', label }
					: {
							...newTabCatalog([{ choices, id }], intl),
							icon: submenuIcon,
							id,
							kind: 'search-submenu',
							label,
						};
			return index === 0 ? [rows] : [{ id: `${id}-separator`, kind: 'separator' }, rows];
		});
}
