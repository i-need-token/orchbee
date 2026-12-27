import type { ReactNode, Ref } from 'react';

import styles from './WorkbenchWindowStartPlace.module.css';

interface WorkbenchWindowStartPlaceProps {
	readonly ref?: Ref<HTMLDivElement> | undefined;
}

/**
 * What the row at the content's upper left keeps clear at its start while the Sidebar is not docked
 * before it: a desktop window's own buttons, as far as they reach past the rail, and after them the
 * Sidebar's button, which floats there.
 */
export function WorkbenchWindowStartPlace({ ref }: WorkbenchWindowStartPlaceProps): ReactNode {
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			// Of a Tab row's width it belongs to neither the Tabs nor their controls.
			data-tab-row-fixed='start'
			data-window-start-place=''
			ref={ref}
		/>
	);
}
