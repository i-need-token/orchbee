import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './MoreBreakdowns.module.css';

interface MoreBreakdownsProps {
	/** The lists. */
	readonly children: React.ReactNode;
	/** Whether the page is narrowed or its chart divided by one of them, so that they have to show. */
	readonly held: boolean;
	/** Whether the person has them open. */
	readonly open: boolean;
	/** What stands over each of the lists. */
	readonly titles: readonly string[];
	readonly onOpen: (open: boolean) => void;
}

/** The lists that few people look at every day: one quiet line that names them, until it is opened. */
export function MoreBreakdowns({
	children,
	held,
	onOpen,
	open,
	titles,
}: MoreBreakdownsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const shown = held || open;
	const line = (
		<>
			<span className={styles['arrow']} data-open={shown ? '' : undefined}>
				<ProductIcon name='chevron-right' size='disclosure' />
			</span>
			<span className={styles['name']}>{intl.formatMessage(usagePageMessages.breakdowns)}</span>
			{shown ? null : <span className={styles['titles']}>{titles.join(' · ')}</span>}
		</>
	);
	return (
		<section className={styles['root']}>
			{held ? (
				// Nothing to press: what the page is narrowed to never goes out of sight.
				<p className={styles['line']}>{line}</p>
			) : (
				<button
					aria-expanded={open}
					className={styles['line']}
					type='button'
					onClick={() => onOpen(!open)}
				>
					{line}
				</button>
			)}
			{shown ? children : null}
		</section>
	);
}
