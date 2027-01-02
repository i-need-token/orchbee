import { ContextMenuGroup, MenuSearch } from '@orchbee/ui/components';
import { type ReactNode, useState } from 'react';

import type {
	TabStripNewTabChoice,
	TabStripNewTabSection,
} from '../../../../../../types/tab-strip-options';
import { findNewTabChoices } from '../../../../../../utils/new-tab-choices';
import { TabStripNewTabRows } from '../tab-strip-new-tab-rows/TabStripNewTabRows';

interface TabStripNewTabSearchProps {
	readonly onChoose: (choice: TabStripNewTabChoice) => void;
	readonly search: { readonly emptyLabel: string; readonly label: string };
	readonly section: TabStripNewTabSection;
}

/** A section's submenu under a search field, which finds every choice of the section. */
export function TabStripNewTabSearch({
	onChoose,
	search,
	section,
}: TabStripNewTabSearchProps): ReactNode {
	const [query, setQuery] = useState('');
	const matches = findNewTabChoices(section, query);
	return (
		<MenuSearch
			emptyLabel={matches.length > 0 ? undefined : search.emptyLabel}
			label={search.label}
			query={query}
			onQueryChange={setQuery}
		>
			<ContextMenuGroup key={query}>
				<TabStripNewTabRows choices={matches} onChoose={onChoose} />
			</ContextMenuGroup>
		</MenuSearch>
	);
}
