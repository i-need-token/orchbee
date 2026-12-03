import { MenuSearch } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type {
	WorkbenchActionMenuCatalog,
	WorkbenchActionMenuGroup,
} from '../../types/workbench-action-menu';

interface WorkbenchActionMenuSearchListProps {
	readonly catalog: WorkbenchActionMenuCatalog;
	/** The surrounding menu's own groups and rows, so a choice closes that menu as any row does. */
	readonly renderGroups: (groups: readonly WorkbenchActionMenuGroup[]) => ReactNode;
}

/** A catalog's search field and the groups it finds; it mounts with its menu, so each opening starts unfiltered. */
export function WorkbenchActionMenuSearchList({
	catalog,
	renderGroups,
}: WorkbenchActionMenuSearchListProps): ReactNode {
	const [query, setQuery] = useState('');
	const groups = catalog.groups(query).filter((group) => group.commands.length > 0);
	return (
		<MenuSearch
			emptyLabel={groups.length === 0 ? catalog.emptyLabel(query) : undefined}
			label={catalog.searchLabel}
			query={query}
			onQueryChange={setQuery}
		>
			{renderGroups(groups)}
		</MenuSearch>
	);
}
