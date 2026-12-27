import type { ReactElement, ReactNode } from 'react';

import styles from './DesktopCloseUp.module.css';

/**
 * Parts of the desktop application without its window, a little larger than in the product, on
 * whatever ground holds them: for a picture of one thing, which a whole window would make small. Its
 * colors are the product's own system colors in the light look its root scopes. It is as large as its
 * holder, and a picture labelled by `label`.
 */
export function DesktopCloseUp({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['closeUp']}
			data-drawn-window=''
			data-theme='light'
			role='img'
			aria-label={label}
		>
			{children}
		</div>
	);
}
