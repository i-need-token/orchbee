import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './ToolbarEnd.module.css';

interface ToolbarEndProps {
	/** The names of all that the person chose in the lists. */
	readonly chosen: readonly string[];
	/** How far older records are read; null once they all are. */
	readonly reading: string | null;
	/** Whether the page shows the picture to share; null while there is nothing to share. */
	readonly sharing: boolean | null;
	readonly onClear: () => void;
	readonly onShare: () => void;
}

/** The end of the page's toolbar: all that the page is narrowed to, taken off in one press. */
export function ToolbarEnd({
	chosen,
	onClear,
	onShare,
	reading,
	sharing,
}: ToolbarEndProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [first, ...others] = chosen;
	return (
		<div className={styles['root']}>
			{reading === null ? null : (
				<p className={styles['reading']} role='status'>
					{reading}
				</p>
			)}
			{first === undefined ? null : (
				<button
					aria-label={intl.formatMessage(usagePageMessages.filtersClear)}
					className={styles['chosen']}
					type='button'
					onClick={onClear}
				>
					<span className={styles['name']}>
						{others.length === 0
							? first
							: intl.formatMessage(usagePageMessages.filtersCount, { count: chosen.length })}
					</span>
					<ProductIcon name='close' />
				</button>
			)}
			{sharing === null ? null : (
				<Button
					aria-pressed={sharing}
					className={styles['share']}
					size='xs'
					variant={sharing ? 'secondary' : 'ghost'}
					onClick={onShare}
				>
					{intl.formatMessage(usagePageMessages.share)}
				</Button>
			)}
		</div>
	);
}
