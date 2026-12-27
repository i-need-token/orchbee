import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './DockLine.module.css';

interface DockLineProps {
	/** What it is about, at its start. */
	readonly icon: ReactNode;
	readonly children: ReactNode;
	/** What the person can do about it, at its end. */
	readonly actions?: ReactNode;
	/** For a line that opens: whether what it stands for shows, and the element that does. */
	readonly toggle?:
		| { readonly controls: string; readonly onToggle: () => void; readonly open: boolean }
		| undefined;
	/** Whether it says that something did not work, which its icon then shows. */
	readonly failed?: boolean | undefined;
}

/**
 * One line above the input box that says something of the conversation, its icon where a card in the
 * box has its sign, and what to do about it at its end.
 */
export function DockLine({ actions, children, failed, icon, toggle }: DockLineProps): ReactNode {
	const said = (
		<>
			<span className={styles['icon']} data-failed={failed === true ? '' : undefined}>
				{icon}
			</span>
			<span className={styles['text']}>{children}</span>
		</>
	);
	return (
		<div className={styles['line']}>
			{toggle === undefined ? (
				<span className={styles['said']}>{said}</span>
			) : (
				<button
					aria-controls={toggle.open ? toggle.controls : undefined}
					aria-expanded={toggle.open}
					className={styles['toggle']}
					type='button'
					onClick={toggle.onToggle}
				>
					{said}
					<span className={styles['chevron']}>
						<ProductIcon name={toggle.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
					</span>
				</button>
			)}
			{actions === undefined || actions === null ? null : (
				<span className={styles['actions']}>{actions}</span>
			)}
		</div>
	);
}
