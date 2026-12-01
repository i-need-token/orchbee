import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type * as React from 'react';

import { keepFocus } from '../../utils/keepFocus';
import styles from './QuickPickButton.module.css';

interface QuickPickButtonProps {
	/** The icon in `icon`'s place while the pointer is over the button's row. */
	readonly hoverIcon: ProductIconName | undefined;
	readonly icon: ProductIconName;
	readonly label: string;
	/** Whether Tab reaches it. */
	readonly reachable?: boolean;
	readonly onPress: () => void;
}

/** A button of a pick, whose press keeps the keys in the field and does not choose a row. */
export function QuickPickButton({
	hoverIcon,
	icon,
	label,
	onPress,
	reachable = false,
}: QuickPickButtonProps): React.ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						className={styles['root']}
						data-rests={hoverIcon === undefined ? undefined : ''}
						size='icon-xs'
						tabIndex={reachable ? undefined : -1}
						variant='ghost'
						onClick={(event) => {
							event.stopPropagation();
							onPress();
						}}
						onPointerDown={keepFocus}
					/>
				}
			>
				{hoverIcon === undefined ? (
					<ProductIcon name={icon} />
				) : (
					<>
						<span className={styles['restIcon']}>
							<ProductIcon name={icon} />
						</span>
						<span className={styles['hoverIcon']}>
							<ProductIcon name={hoverIcon} />
						</span>
					</>
				)}
			</TooltipTrigger>
			<TooltipContent side='bottom'>{label}</TooltipContent>
		</Tooltip>
	);
}
