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
	/** Whether a card says what the door leads to under the pointer; the keys then have the tooltip. */
	readonly hasCard?: boolean | undefined;
	readonly icon: ProductIconName;
	readonly label: string;
	/** A small dot at the icon's corner says that something new waits behind the door, as `label` does. */
	readonly marked?: boolean | undefined;
	/** Absent while the Action is unavailable, which the button then says. */
	readonly onPress: ((event: React.MouseEvent<HTMLButtonElement>) => void) | undefined;
	readonly ref?: React.Ref<HTMLButtonElement> | undefined;
	/** Absent for a door that no Action opens. */
	readonly shortcutId?: string | undefined;
	readonly shortcutLabel?: string | undefined;
	readonly slot: string;
}

/** What the rail does or opens for the whole window, as an icon. */
export function RailDoor({
	hasCard = false,
	icon,
	label,
	marked = false,
	onPress,
	ref,
	shortcutId,
	shortcutLabel,
	slot,
}: RailDoorProps): React.ReactNode {
	return (
		<Tooltip
			onOpenChange={(open, details) => {
				if (open && hasCard && details.reason === 'trigger-hover') details.cancel();
			}}
		>
			<TooltipTrigger
				render={
					<button
						ref={ref}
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
				<ProductIcon name={icon} size='navigation' />
				{marked ? <span aria-hidden='true' className={styles['mark']} /> : null}
			</TooltipTrigger>
			<TooltipContent side='right'>
				{label}
				{shortcutLabel === undefined ? null : <Kbd>{shortcutLabel}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
