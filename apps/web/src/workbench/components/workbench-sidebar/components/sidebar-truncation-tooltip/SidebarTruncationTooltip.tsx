import { Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { isTextCutShort } from '../../../../utils/isTextCutShort';

/** The gap between the tooltip and what it opens under, the tooltip's own. */
const TOOLTIP_GAP = 4;

interface SidebarTruncationTooltipProps {
	readonly children: React.ReactNode;
	/**
	 * The row the text stands in, where the row shows more below the text, as a Workspace's lower
	 * lines: the tooltip opens under the row instead of the text.
	 */
	readonly clears?: React.RefObject<HTMLElement | null> | undefined;
	/** The whole text, shown below the row. */
	readonly content: string;
	/** The element that truncates; its own content or a descendant may be the part cut short. */
	readonly render: React.ReactElement;
}

/** A row's text names itself in a tooltip only while the row cuts it short. */
export function SidebarTruncationTooltip({
	children,
	clears,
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
			<TooltipContent
				align='start'
				side='bottom'
				sideOffset={() => {
					const row = clears?.current?.getBoundingClientRect();
					const text = triggerReference.current?.getBoundingClientRect();
					return row === undefined || text === undefined
						? TOOLTIP_GAP
						: Math.max(row.bottom - text.bottom, 0) + TOOLTIP_GAP;
				}}
			>
				{content}
			</TooltipContent>
		</Tooltip>
	);
}
