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
