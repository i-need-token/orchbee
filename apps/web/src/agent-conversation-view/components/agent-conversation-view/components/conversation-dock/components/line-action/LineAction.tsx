import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

interface LineActionProps {
	readonly icon: ProductIconName;
	/** What it does, which its tooltip says. */
	readonly label: string;
	/** Why it cannot be done now, in place of what it does; null or undefined where it can. */
	readonly held?: string | null | undefined;
	/** Whether there is nothing for it to do, which needs no words, as at the end of a list. */
	readonly disabled?: boolean | undefined;
	/** Whether the arrow keys stop on it, as the first control of a row that takes no press itself. */
	readonly stop?: boolean | undefined;
	readonly onClick: () => void;
}

/** Something to do with what a line or a row says, at its end: an icon, named by its tooltip. */
export function LineAction({
	disabled = false,
	held,
	icon,
	label,
	onClick,
	stop = false,
}: LineActionProps): ReactNode {
	const blocked = held !== null && held !== undefined;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-disabled={blocked ? true : undefined}
						aria-label={label}
						data-page-stop={stop ? '' : undefined}
						disabled={disabled}
						size='icon-xs'
						type='button'
						variant='ghost'
						onClick={blocked ? undefined : onClick}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent>{blocked ? held : label}</TooltipContent>
		</Tooltip>
	);
}
