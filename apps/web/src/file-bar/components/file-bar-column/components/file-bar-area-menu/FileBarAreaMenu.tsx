import { fileBarMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { ReactNode, RefObject } from 'react';

import type { FileBarRowMenuEntry } from '../../../../file-bar-contract';
import { useFileBarRowMenu } from '../../hooks/useFileBarRowMenu';
import styles from './FileBarAreaMenu.module.css';

interface FileBarAreaMenuProps {
	/** The File Bar's Area menu as it opens. */
	readonly entries: () => readonly FileBarRowMenuEntry[];
	/** The toggles row the button ends, whose selected toggle takes the keys back from a chosen item. */
	readonly rowReference: RefObject<HTMLElement | null>;
}

/**
 * The ⋯ ending the File Bar's toggles row, which opens its Area menu as the ⋯ ending a Tab row opens
 * an Area's. A chosen item runs as the closed menu gives the keys back, as the row's own menu does, so
 * hiding the File Bar hands them to the terminal as it leaves.
 */
export function FileBarAreaMenu({ entries, rowReference }: FileBarAreaMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	const menu = useFileBarRowMenu(rowReference, entries);
	const label = intl.formatMessage(fileBarMessages.menu);
	return (
		<span className={styles['root']}>
			{/* The button names itself under the pointer, except while its menu stands there. */}
			<Tooltip disabled={menu.open}>
				<DropdownMenu onOpenChange={menu.onOpenChange} open={menu.open}>
					<DropdownMenuTrigger
						render={
							<TooltipTrigger
								render={
									<Button
										aria-label={label}
										className={styles['more']}
										size='icon-sm'
										variant='ghost'
									/>
								}
							/>
						}
					>
						<ProductIcon name='ellipsis' />
					</DropdownMenuTrigger>
					<DropdownMenuContent align='end' className={styles['menu']} finalFocus={menu.finalFocus}>
						{menu.entries.map((entry) =>
							entry.kind === 'separator' ? (
								<DropdownMenuSeparator key={entry.id} />
							) : (
								<DropdownMenuItem
									disabled={entry.disabled}
									key={entry.id}
									onClick={() => menu.choose(entry)}
								>
									{entry.kind === 'command' ? (
										<ProductIcon name={entry.icon} size='menu-leading' />
									) : null}
									{entry.label}
								</DropdownMenuItem>
							),
						)}
					</DropdownMenuContent>
				</DropdownMenu>
				<TooltipContent align='end' side='bottom'>
					{label}
				</TooltipContent>
			</Tooltip>
		</span>
	);
}
