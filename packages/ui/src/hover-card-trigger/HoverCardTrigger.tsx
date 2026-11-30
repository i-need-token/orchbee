import { PreviewCard } from '@base-ui/react/preview-card';
import type { ReactElement, ReactNode } from 'react';

import type { HoverCardHandle } from '../hover-card';

interface HoverCardTriggerProps<Payload> {
	readonly children: ReactNode;
	/** How long the pointer rests here before the card shows, in milliseconds. */
	readonly delay: number;
	readonly handle: HoverCardHandle<Payload>;
	/** What the card shows while it is here. */
	readonly payload: Payload;
	/** The element that shows the card, which holds the children. */
	readonly render: ReactElement;
}

/** What shows a hover card while the pointer rests on it. */
export function HoverCardTrigger<Payload>({
	children,
	delay,
	handle,
	payload,
	render,
}: HoverCardTriggerProps<Payload>): ReactNode {
	return (
		<PreviewCard.Trigger delay={delay} handle={handle} payload={payload} render={render}>
			{children}
		</PreviewCard.Trigger>
	);
}
