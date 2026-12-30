import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './ToolbarEnd.module.css';

interface ToolbarEndProps {
	/** The names of all that the person chose in the lists. */
	readonly chosen: readonly string[];
	/** How far older records are read; null once they all are. */
	readonly reading: string | null;
	readonly shareButton: React.RefObject<HTMLButtonElement | null>;
	readonly onClear: () => void;
	/** Opens the picture to share; null while there is nothing to share. */
	readonly onShare: (() => void) | null;
}

/** The end of the page's toolbar: all that the page is narrowed to, taken off in one press. */
export function ToolbarEnd({
	chosen,
	onClear,
	onShare,
	reading,
	shareButton,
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
			{onShare === null ? null : (
				<Button
					ref={shareButton}
					aria-haspopup='dialog'
					className={styles['share']}
					size='xs'
					variant='ghost'
					onClick={onShare}
				>
					{intl.formatMessage(usagePageMessages.share)}
				</Button>
			)}
		</div>
	);
}
