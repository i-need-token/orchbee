import {
	Button,
	ProductIcon,
	type ProductIconName,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './IconAction.module.css';

interface IconActionProps {
	readonly disabled?: boolean;
	readonly icon: ProductIconName;
	readonly label: string;
	/** Whether what it switches is on; absent for a press that switches nothing. */
	readonly pressed?: boolean;
	readonly onPress: () => void;
}

/** A quiet button that is only an icon, whose name a tooltip shows. */
export function IconAction({
	disabled = false,
	icon,
	label,
	onPress,
	pressed,
}: IconActionProps): React.ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						aria-pressed={pressed}
						className={styles['root']}
						disabled={disabled}
						size='icon-xs'
						variant='ghost'
						onClick={onPress}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent side='bottom'>{label}</TooltipContent>
		</Tooltip>
	);
}
