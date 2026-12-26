import type { ReactNode } from 'react';

import { NavigationIcon, type NavigationIconView } from '../../navigation-icon';

/**
 * A Workspace's or a Project's own icon as the mark that leads its row of a menu. Undefined where
 * it has none: the row then keeps the icon it has without one.
 */
export function navigationIconMark(view: NavigationIconView | null): ReactNode | undefined {
	return view === null ? undefined : <NavigationIcon size='inline' view={view} />;
}
