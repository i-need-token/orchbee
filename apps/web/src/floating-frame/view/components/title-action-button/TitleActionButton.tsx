import {
	Button,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { keepFrameKeys, type FrameKeysArea } from '../../frame-keys';
import styles from './TitleActionButton.module.css';

interface TitleActionButtonProps {
	readonly disabled?: boolean | undefined;
	readonly icon: ProductIconName;
	/** Where a press leaves the keys; the floating frame the button is in when absent. */
	readonly keysArea?: FrameKeysArea | undefined;
	readonly label: string;
	/** Whether a button that toggles is on; absent for one that does not. */
	readonly pressed?: boolean | undefined;
	readonly shortcut: string | undefined;
	/** The size of the row it stands in: a floating frame's own, or a Panel's smaller title bar. */
	readonly size: 'icon-sm' | 'icon-xs';
	readonly slot?: string | undefined;
	readonly onPress: () => void;
}

/** A title action's icon button, whose tooltip names it with the keys that run it. */
export function TitleActionButton({
	disabled,
	icon,
	keysArea,
	label,
	pressed,
	shortcut,
	size,
	slot,
	onPress,
}: TitleActionButtonProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						aria-pressed={pressed}
						className={styles['action']}
						data-size={size}
						data-slot={slot}
						disabled={disabled}
						size={size}
						variant='ghost'
						onClick={onPress}
						onMouseDown={(event) => keepFrameKeys(event, keysArea)}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent align='end' side='bottom'>
				{label}
				{shortcut === undefined ? null : <Kbd>{shortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
