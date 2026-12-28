import type { ReactElement, ReactNode } from 'react';

import styles from './TextLink.module.css';

/** Words of a sentence that lead to a page outside the site, which opens in a new tab. */
export function TextLink({ href, children }: { href: string; children: ReactNode }): ReactElement {
	return (
		<a className={styles['link']} href={href} target='_blank' rel='noreferrer'>
			{children}
		</a>
	);
}
