import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './StarHintCard.module.css';

interface StarHintCardProps {
	readonly onClose: () => void;
	readonly onStar: () => void;
	/** Gives the keys back to the terminal, where a press by key leaves them on a button that goes. */
	readonly returnFocus: (() => void) | undefined;
}

/** A pointer press on the card leaves the focus where it is: in the terminal the person types in. */
function keepFocus(event: React.MouseEvent<HTMLElement>): void {
	event.preventDefault();
}

/** The one-time hint that asks for a star, above the sidebar's footer: one line and one button. */
export function StarHintCard({ onClose, onStar, returnFocus }: StarHintCardProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const press =
		(act: () => void) =>
		({ currentTarget }: React.MouseEvent<HTMLElement>): void => {
			const focused = currentTarget === document.activeElement;
			act();
			if (focused) returnFocus?.();
		};
	return (
		<div
			className={styles['card']}
			data-slot='workbench-sidebar-star-hint'
			role='status'
			onMouseDown={keepFocus}
		>
			<p className={styles['message']}>{intl.formatMessage(workbenchMessages.starHint)}</p>
			<Button
				aria-label={intl.formatMessage(workbenchMessages.notificationClose)}
				className={styles['close']}
				size='icon-xs'
				type='button'
				variant='ghost'
				onClick={press(onClose)}
			>
				<ProductIcon name='close' />
			</Button>
			<Button
				className={styles['action']}
				size='xs'
				type='button'
				variant='outline'
				onClick={press(onStar)}
			>
				{intl.formatMessage(workbenchMessages.starRepositoryButton)}
			</Button>
		</div>
	);
}
