import { Button, ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './WebPageCard.module.css';

/** A button of the card, in the order the card shows them. */
interface WebPageCardButton {
	readonly disabled?: boolean | undefined;
	readonly icon?: ProductIconName | undefined;
	readonly id: string;
	readonly label: string;
	readonly onPress: (event: React.MouseEvent<HTMLElement>) => void;
	/** The card's one way forward, which stands out from the others. */
	readonly primary?: boolean | undefined;
}

/** A line under the heading; `code` sets it as an identifier, as an error's code is. */
interface WebPageCardDetail {
	readonly code?: boolean | undefined;
	readonly id: string;
	readonly text: React.ReactNode;
}

interface WebPageCardProps {
	readonly buttons: readonly WebPageCardButton[];
	/** What the card asks for between its lines and its buttons, as a sign-in's fields. */
	readonly children?: React.ReactNode;
	readonly details?: readonly WebPageCardDetail[] | undefined;
	readonly heading: React.ReactNode;
	/** A quiet line after the buttons, as why one of them is unavailable. */
	readonly note?: string | undefined;
}

/**
 * What a page's place shows where the page itself does not: one sentence, the lines that say more,
 * and the buttons that act on it, at the middle of the place.
 */
export function WebPageCard({
	buttons,
	children,
	details = [],
	heading,
	note,
}: WebPageCardProps): React.ReactNode {
	return (
		<div className={styles['root']} data-slot='web-page-card'>
			<div className={styles['card']}>
				<p className={styles['heading']}>{heading}</p>
				{details.map((detail) => (
					<p className={detail.code === true ? styles['code'] : styles['detail']} key={detail.id}>
						{detail.text}
					</p>
				))}
				{children}
				{buttons.length === 0 ? null : (
					<div className={styles['buttons']}>
						{buttons.map((button) => (
							<Button
								disabled={button.disabled}
								key={button.id}
								size='sm'
								variant={button.primary === true ? 'default' : 'outline'}
								onClick={button.onPress}
							>
								{button.icon === undefined ? null : <ProductIcon name={button.icon} />}
								{button.label}
							</Button>
						))}
					</div>
				)}
				{note === undefined ? null : <p className={styles['note']}>{note}</p>}
			</div>
		</div>
	);
}
