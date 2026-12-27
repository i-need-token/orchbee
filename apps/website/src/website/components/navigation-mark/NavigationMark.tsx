import type { ReactElement } from 'react';

import styles from './NavigationMark.module.css';

/** The colors of the icons the drawn windows show, five of those the product picks by itself. */
export type NavigationMarkColor = 'blue' | 'indigo' | 'purple' | 'teal' | 'violet';

const WORDS = /[^\p{L}\p{N}]+/u;

/** The letters the product shows for a name: the first of each of its first two words, or the first
 * two of its only word, beginning with a capital. */
function lettersOf(name: string): string {
	const [first = '', second] = name.split(WORDS).filter((word) => word !== '');
	const letters = second === undefined ? first.slice(0, 2) : first.slice(0, 1) + second.slice(0, 1);
	return second === undefined
		? letters.slice(0, 1).toUpperCase() + letters.slice(1)
		: letters.toUpperCase();
}

/**
 * The icon the product gives a Project or a Workspace until a person chooses another: two letters of
 * its name in the icon's color on a light tile of it. It is 18 px beside a Workspace's name (`row`) and
 * 28 px where it stands for a Project by itself (`tile`).
 */
export function NavigationMark({
	name,
	color,
	size = 'row',
}: {
	name: string;
	color: NavigationMarkColor;
	size?: 'row' | 'tile';
}): ReactElement {
	return (
		<svg
			className={styles['mark']}
			viewBox={size === 'tile' ? '-1.6 -1.6 19.2 19.2' : '0 0 16 16'}
			data-color={color}
			data-size={size}
			aria-hidden='true'
		>
			<text x='8' y='10.99' fontSize='8.2' textAnchor='middle'>
				{lettersOf(name)}
			</text>
		</svg>
	);
}
