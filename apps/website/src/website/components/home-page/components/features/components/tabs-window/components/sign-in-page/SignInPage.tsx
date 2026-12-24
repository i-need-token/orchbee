import type { ReactElement } from 'react';

import { cueOf } from '../../../../../../../figure/figure-attributes';
import type { Cue } from '../../../../../../../figure/tellStory';
import styles from './SignInPage.module.css';

/** The page the Agent works on, an invented shop's: it asks for a password (`before`), and once the
 * Agent has changed it, for a passkey (`after`). Its words are the shop's own, English in every page
 * language. */
export function SignInPage({ before, after }: { before: Cue; after: Cue }): ReactElement {
	return (
		<div className={styles['page']}>
			<div className={styles['card']}>
				<span className={styles['title']}>Welcome back</span>
				<Field name='Email' value='mia@example.com' />
				<div className={styles['way']} data-cut='' data-cue={cueOf(before)}>
					<Field name='Password' value='••••••••••' />
					<span className={styles['button']}>Sign in</span>
				</div>
				<div className={styles['way']} data-cue={cueOf(after)}>
					<span className={styles['button']}>
						<svg className={styles['key']} viewBox='0 0 16 16' aria-hidden='true'>
							<path d='M5.5 5.5a2.75 2.75 0 1 0 0 5.5a2.75 2.75 0 1 0 0-5.5M8.25 8.25h6v2.25M11.5 8.25v2' />
						</svg>
						Sign in with a passkey
					</span>
				</div>
			</div>
		</div>
	);
}

function Field({ name, value }: { name: string; value: string }): ReactElement {
	return (
		<span className={styles['field']}>
			{name}
			<span className={styles['value']}>{value}</span>
		</span>
	);
}
