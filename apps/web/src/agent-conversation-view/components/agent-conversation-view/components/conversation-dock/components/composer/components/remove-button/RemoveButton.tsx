import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

interface RemoveButtonProps {
	/** Its accessible name, which says what it takes out. */
	readonly label: string;
	readonly onRemove: () => void;
	readonly tooltip: string;
}

/** The way to take one thing out of the next message, which its tooltip names. */
export function RemoveButton({ label, onRemove, tooltip }: RemoveButtonProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={<Button aria-label={label} size='icon-xs' variant='ghost' onClick={onRemove} />}
			>
				<ProductIcon name='close' />
			</TooltipTrigger>
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
}
