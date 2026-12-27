import {
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './RailDoor.module.css';

interface RailDoorProps {
	readonly icon: ProductIconName;
	readonly label: string;
	/** A small dot at the icon's corner says that something new waits behind the door, as `label` does. */
	readonly marked?: boolean | undefined;
	/** Absent while the Action is unavailable, which the button then says. */
	readonly onPress: ((event: React.MouseEvent) => void) | undefined;
	readonly shortcutId: string;
	readonly shortcutLabel: string | undefined;
	readonly slot: string;
}

/** A page or surface that belongs to no Workspace, as an icon at the rail's foot. */
export function RailDoor({
	icon,
	label,
	marked = false,
	onPress,
	shortcutId,
	shortcutLabel,
	slot,
}: RailDoorProps): React.ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-disabled={onPress === undefined}
						aria-label={label}
						className={styles['root']}
						data-shortcut-action={shortcutId}
						data-slot={slot}
						type='button'
						onClick={onPress}
					/>
				}
			>
				<ProductIcon name={icon} />
				{marked ? <span aria-hidden='true' className={styles['mark']} /> : null}
			</TooltipTrigger>
			<TooltipContent side='right'>
				{label}
				{shortcutLabel === undefined ? null : <Kbd>{shortcutLabel}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
