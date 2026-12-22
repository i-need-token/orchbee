import type { ReactNode } from 'react';

/** What a drag carries, as the place a release would put it shows it: its icon and its name. */
export interface WorkbenchDragGhost {
	readonly icon: ReactNode;
	readonly title: string;
}
