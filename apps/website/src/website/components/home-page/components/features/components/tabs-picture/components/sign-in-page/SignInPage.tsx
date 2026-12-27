import type { ReactElement } from 'react';

import styles from './SignInPage.module.css';

/** The page of an invented shop where a customer signs in with a passkey, in the shop's own look. Its
 * words are the shop's own, English in every page language. */
export function SignInPage(): ReactElement {
	return (
		<div className={styles['page']}>
			<span className={styles['shop']}>halden</span>
			<div className={styles['form']}>
				<span className={styles['title']}>Welcome back</span>
				<span className={styles['field']}>
					Email
					<span className={styles['value']}>mia@example.com</span>
				</span>
				<span className={styles['button']}>
					<svg className={styles['key']} viewBox='0 0 16 16' aria-hidden='true'>
						<path d='M5.5 5.5a2.75 2.75 0 1 0 0 5.5a2.75 2.75 0 1 0 0-5.5M8.25 8.25h6v2.25M11.5 8.25v2' />
					</svg>
					Sign in with a passkey
				</span>
				<span className={styles['other']}>New here? Create an account</span>
			</div>
		</div>
	);
}
