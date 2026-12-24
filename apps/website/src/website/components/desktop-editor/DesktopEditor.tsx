import type { ReactElement } from 'react';

import { colorCode } from '../desktop-code/colorCode';
import { DesktopCode } from '../desktop-code/DesktopCode';
import styles from './DesktopEditor.module.css';

/** A file in the product's editor: its lines with their numbers, the one the cursor stands on
 * (`cursor`) set off. */
export function DesktopEditor({
	lines,
	cursor,
}: {
	lines: readonly string[];
	cursor: number;
}): ReactElement {
	const numbered = colorCode(lines).map((parts, index) => ({ number: index + 1, parts }));
	return (
		<div className={styles['editor']}>
			{numbered.map(({ number, parts }) => (
				<div
					className={styles['line']}
					key={number}
					data-current={number === cursor ? '' : undefined}
				>
					<span className={styles['number']}>{number}</span>
					<DesktopCode parts={parts} />
				</div>
			))}
		</div>
	);
}
