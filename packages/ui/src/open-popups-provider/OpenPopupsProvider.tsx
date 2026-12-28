import type { ReactNode } from 'react';

import { OpenPopupsContext } from './contexts';
import type { OpenPopups } from './OpenPopups';

interface OpenPopupsProviderProps {
	readonly children: ReactNode;
	readonly popups: OpenPopups;
}

/** Counts every dropdown menu, submenu of one and popover open below it in the tree in `popups`. */
export function OpenPopupsProvider({ children, popups }: OpenPopupsProviderProps): ReactNode {
	return <OpenPopupsContext value={popups}>{children}</OpenPopupsContext>;
}
