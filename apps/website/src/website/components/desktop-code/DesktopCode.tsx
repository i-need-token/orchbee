import type { ReactElement } from 'react';

import type { CodePart } from './colorCode';
import styles from './DesktopCode.module.css';

/** A line of code in the product's syntax colors; what a change touched in it stands out from the
 * line. */
export function DesktopCode({ parts }: { parts: readonly CodePart[] }): ReactElement {
	return (
		<span className={styles['code']}>
			{parts.map(({ text, role, changed }, part) => (
				<span
					key={`${String(part)}:${text}`}
					data-role={role}
					data-changed={changed ? '' : undefined}
				>
					{text}
				</span>
			))}
		</span>
	);
}
