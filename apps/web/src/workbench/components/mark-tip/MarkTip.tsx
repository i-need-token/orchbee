import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

interface MarkTipProps {
	readonly children: React.ReactNode;
	/** The element that holds the mark. */
	readonly mark: React.ReactElement;
	/** What the mark stands for; null where there is nothing to say. */
	readonly tip: React.ReactNode;
}

/**
 * A mark without words of its own that says what it stands for once the pointer rests on it, and for a
 * tap. It is no Tab stop: its accessible name, or the control around it, says the same.
 */
export function MarkTip({ children, mark, tip }: MarkTipProps): React.ReactNode {
	const [open, setOpen] = React.useState(false);
	return (
		<Tooltip disabled={tip === null} disableHoverablePopup open={open} onOpenChange={setOpen}>
			<TooltipTrigger
				closeOnClick={false}
				render={mark}
				onPointerUp={({ pointerType }) => {
					if (pointerType !== 'mouse' && tip !== null) setOpen(true);
				}}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent side='bottom'>{tip}</TooltipContent>
		</Tooltip>
	);
}
