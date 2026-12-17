import {
	Button,
	DropdownMenu,
	DropdownMenuTrigger,
	ProductIcon,
	type ProductIconName,
} from '@orchbee/ui/components';
import type * as React from 'react';

import type { WorkbenchActionMenuEntry } from '../../types/workbench-action-menu';
import { WorkbenchActionDropdownMenuContent } from '../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './WebPageCard.module.css';

/** A button of the card, in the order the card shows them, which acts or opens a menu. */
type WebPageCardButton = {
	readonly disabled?: boolean | undefined;
	readonly icon?: ProductIconName | undefined;
	readonly id: string;
	readonly label: string;
	/** The card's one way forward, which stands out from the others. */
	readonly primary?: boolean | undefined;
} & (
	| { readonly onPress: (event: React.MouseEvent<HTMLElement>) => void }
	| {
			readonly menu: {
				readonly entries: readonly WorkbenchActionMenuEntry[];
				readonly onOpenChange: ((open: boolean) => void) | undefined;
			};
	  }
);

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
	/** Whether what the card says changes while it shows, so that assistive technology reads it. */
	readonly live?: boolean | undefined;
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
	live = false,
	note,
}: WebPageCardProps): React.ReactNode {
	return (
		<div className={styles['root']} data-slot='web-page-card'>
			<div aria-live={live ? 'polite' : undefined} className={styles['card']}>
				<p className={styles['heading']}>{heading}</p>
				{details.map((detail) => (
					<p className={detail.code === true ? styles['code'] : styles['detail']} key={detail.id}>
						{detail.text}
					</p>
				))}
				{children}
				{buttons.length === 0 ? null : (
					<div className={styles['buttons']}>
						{buttons.map((button) => {
							const variant = button.primary === true ? 'default' : 'outline';
							const content = (
								<>
									{button.icon === undefined ? null : <ProductIcon name={button.icon} />}
									{button.label}
								</>
							);
							return 'menu' in button ? (
								<DropdownMenu
									key={button.id}
									onOpenChange={(open) => button.menu.onOpenChange?.(open)}
								>
									<DropdownMenuTrigger
										disabled={button.disabled}
										render={<Button size='sm' variant={variant} />}
									>
										{content}
									</DropdownMenuTrigger>
									<WorkbenchActionDropdownMenuContent align='start' entries={button.menu.entries} />
								</DropdownMenu>
							) : (
								<Button
									disabled={button.disabled}
									key={button.id}
									size='sm'
									variant={variant}
									onClick={button.onPress}
								>
									{content}
								</Button>
							);
						})}
					</div>
				)}
				{note === undefined ? null : <p className={styles['note']}>{note}</p>}
			</div>
		</div>
	);
}
