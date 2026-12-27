import type { ReactElement, ReactNode } from 'react';

import styles from './DesktopSheet.module.css';

/** The sheet the desktop application lays the content of a Tab or of its File Bar on: a plate on the
 * window's ground, whose corners cut what it holds. It is as large as whatever holds it. */
export function DesktopSheet({ children }: { children: ReactNode }): ReactElement {
	return <div className={styles['sheet']}>{children}</div>;
}
