import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { isTextCutShort } from '../../../../utils/isTextCutShort';

interface SidebarTruncationTooltipProps {
	readonly children: React.ReactNode;
	/** The whole text, shown below the row. */
	readonly content: string;
	/** The element that truncates; its own content or a descendant may be the part cut short. */
	readonly render: React.ReactElement;
}

/** A row's text names itself in a tooltip only while the row cuts it short. */
export function SidebarTruncationTooltip({
	children,
	content,
	render,
}: SidebarTruncationTooltipProps): React.ReactNode {
	const [open, setOpen] = React.useState(false);
	const triggerReference = React.useRef<HTMLButtonElement>(null);
	return (
		<Tooltip
			open={open}
			onOpenChange={(next) => setOpen(next && isTextCutShort(triggerReference.current))}
		>
			<TooltipTrigger ref={triggerReference} render={render}>
				{children}
			</TooltipTrigger>
			<TooltipContent align='start' side='bottom'>
				{content}
			</TooltipContent>
		</Tooltip>
	);
}
