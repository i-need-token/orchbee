import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { useNotificationCardFocus } from './hooks/useNotificationCardFocus';
import type { WorkbenchNotificationQueue } from './model/WorkbenchNotificationQueue';
import styles from './WorkbenchNotificationCards.module.css';

interface WorkbenchNotificationCardsProps {
	/** Whether what shows in front lies over an element, as the open file overlay does. */
	readonly isCovered: (element: HTMLElement) => boolean;
	readonly queue: WorkbenchNotificationQueue;
	/** Gives the keys to what shows in front, where no element has them to get back. */
	readonly returnFocus: () => void;
}

/** The cards the queue shows, newest last; errors and warnings announce assertively. */
export function WorkbenchNotificationCards({
	isCovered,
	queue,
	returnFocus,
}: WorkbenchNotificationCardsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const cards = React.useSyncExternalStore(queue.subscribe, queue.getSnapshot);
	const cardsReference = React.useRef<HTMLDivElement>(null);
	const onFocus = useNotificationCardFocus(queue, cardsReference, isCovered, returnFocus);
	if (cards.length === 0) return null;
	return (
		<div
			className={styles['cards']}
			data-slot='workbench-notification-cards'
			onFocus={onFocus}
			ref={cardsReference}
		>
			{cards.map((card) => (
				<div
					className={styles['card']}
					data-notification-card={card.id}
					data-severity={card.severity}
					key={card.id}
					role={card.severity === 'info' ? 'status' : 'alert'}
					tabIndex={-1}
					onKeyDown={(event) => {
						if (event.key !== 'Escape') return;
						event.preventDefault();
						queue.dismiss(card.id);
					}}
				>
					<span className={styles['severity']} aria-hidden='true'>
						<ProductIcon name={card.severity === 'info' ? 'info' : 'warning'} />
					</span>
					<p className={styles['message']}>{card.message}</p>
					<Button
						aria-label={intl.formatMessage(workbenchMessages.notificationClose)}
						className={styles['close']}
						size='icon-xs'
						variant='ghost'
						type='button'
						onClick={() => queue.dismiss(card.id)}
					>
						<ProductIcon name='close' />
					</Button>
					{card.buttons.length === 0 ? null : (
						<div className={styles['actions']}>
							{card.buttons.map((label, index) => (
								<Button
									key={label}
									size='xs'
									variant='outline'
									type='button'
									onClick={() => queue.choose(card.id, index)}
								>
									{label}
								</Button>
							))}
						</div>
					)}
				</div>
			))}
		</div>
	);
}
