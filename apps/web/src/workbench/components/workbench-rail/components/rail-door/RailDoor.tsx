import {
	DropdownMenu,
	DropdownMenuTrigger,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchActionMenuEntry } from '../../../../types/workbench-action-menu';
import { WorkbenchActionDropdownMenuContent } from '../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import styles from './RailDoor.module.css';

interface RailDoorProps {
	/** Whether a card says what the door leads to, in the tooltip's place. */
	readonly hasCard?: boolean | undefined;
	readonly icon: ProductIconName;
	readonly label: string;
	/** A small dot at the icon's corner says that something new waits behind the door, as `label` does. */
	readonly marked?: boolean | undefined;
	/** The menu that a press opens beside the door, for one that leads to several things. */
	readonly menu?: readonly WorkbenchActionMenuEntry[] | undefined;
	/** Absent for a menu, and while the Action is unavailable, which the button then says. */
	readonly onPress?: ((event: React.MouseEvent<HTMLButtonElement>) => void) | undefined;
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
	menu,
	onPress,
	ref,
	shortcutId,
	shortcutLabel,
	slot,
}: RailDoorProps): React.ReactNode {
	const [menuOpen, setMenuOpen] = React.useState(false);
	const button = (
		<button
			ref={ref}
			aria-disabled={menu === undefined && onPress === undefined}
			aria-label={label}
			className={styles['root']}
			data-shortcut-action={shortcutId}
			data-slot={slot}
			type='button'
			onClick={onPress}
		/>
	);
	const picture = (
		<>
			<ProductIcon name={icon} size='navigation' />
			{marked ? <span aria-hidden='true' className={styles['mark']} /> : null}
		</>
	);
	return (
		<Tooltip
			onOpenChange={(open, details) => {
				if (open && (hasCard || menuOpen)) details.cancel();
			}}
		>
			{menu === undefined ? (
				<TooltipTrigger render={button}>{picture}</TooltipTrigger>
			) : (
				<DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
					<DropdownMenuTrigger render={<TooltipTrigger render={button} />}>
						{picture}
					</DropdownMenuTrigger>
					{/* The doors stand at the window's foot, so the menu grows up from the pressed one. */}
					<WorkbenchActionDropdownMenuContent align='end' entries={menu} side='right' />
				</DropdownMenu>
			)}
			<TooltipContent side='right'>
				{label}
				{shortcutLabel === undefined ? null : <Kbd>{shortcutLabel}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
