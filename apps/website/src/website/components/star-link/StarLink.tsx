import type { ReactElement } from 'react';

import { joinClassNames } from '../../joinClassNames';
import { REPOSITORY_URL } from '../../release';
import { Icon } from '../icon/Icon';
import styles from './StarLink.module.css';

// The small stars around the link, each placed and timed by its own rule.
const SPARKLES = ['first', 'second', 'third', 'fourth', 'fifth'] as const;

/**
 * The link that asks the visitor to star the repository on GitHub: an outlined pill in the home
 * page's look. While a pointer rests on it, or the keyboard focuses it, small stars twinkle around it
 * and its star turns gold; where nothing hovers, they twinkle once as it appears. It opens GitHub at
 * once, in a new tab. `label` is what it says and its name. With `short`, it shows GitHub's mark and
 * that shorter word instead, as the home page's bar does, and stays still as it appears. A `small`
 * link on a phone shows GitHub's mark alone, its words kept as its name.
 */
export function StarLink({
	label,
	short,
	size = 'regular',
}: {
	label: string;
	short?: string;
	size?: 'regular' | 'small';
}): ReactElement {
	return (
		<a
			className={joinClassNames(
				styles['link'],
				size === 'small' && styles['small'],
				short === undefined && styles['arriving'],
			)}
			href={REPOSITORY_URL}
			target='_blank'
			rel='noreferrer'
			aria-label={short === undefined ? undefined : label}
		>
			{short === undefined ? (
				<svg
					className={styles['star']}
					viewBox='0 0 16 16'
					strokeWidth='1.6'
					strokeLinejoin='round'
					aria-hidden='true'
				>
					<path d='M8 1.9 9.56 6.26 14.18 6.39 10.52 9.22 11.82 13.66 8 11.05 4.18 13.66 5.48 9.22 1.82 6.39 6.44 6.26Z' />
				</svg>
			) : null}
			<span className={joinClassNames(styles['mark'], short === undefined && styles['phoneMark'])}>
				<Icon name='github' />
			</span>
			<span className={styles['words']}>{short ?? label}</span>
			<span className={styles['sparkles']} aria-hidden='true'>
				{SPARKLES.map((sparkle) => (
					<i className={joinClassNames(styles['sparkle'], styles[sparkle])} key={sparkle} />
				))}
			</span>
		</a>
	);
}
