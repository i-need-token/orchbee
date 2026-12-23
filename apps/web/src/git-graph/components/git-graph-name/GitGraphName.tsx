import type { ReactNode } from 'react';

import styles from './GitGraphName.module.css';

interface GitGraphNameProps {
	/** A branch's or a tag's. */
	readonly name: string;
	/** Whether a sign stands for its folders; the room it has decides where this is left out. */
	readonly short?: boolean | undefined;
}

/**
 * A branch's or a tag's name. Its last part tells it apart, so the folders before it are quiet, and
 * where there is no room for all of it a sign stands for them.
 */
export function GitGraphName({ name, short }: GitGraphNameProps): ReactNode {
	const start = name.lastIndexOf('/') + 1;
	const leaf = name.slice(start);
	const whole = (
		<>
			<span className={styles['folder']}>{name.slice(0, start)}</span>
			{leaf}
		</>
	);
	const shortened = (
		<>
			<span className={styles['folder']}>…/</span>
			{leaf}
		</>
	);
	if (start === 0 || short !== undefined) {
		return (
			<span className={styles['line']}>{start > 0 && short === true ? shortened : whole}</span>
		);
	}
	return (
		<span className={styles['root']}>
			<span aria-hidden='true' className={styles['short']}>
				{shortened}
			</span>
			<span className={styles['whole']}>{whole}</span>
		</span>
	);
}
