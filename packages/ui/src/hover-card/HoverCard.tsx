import { PreviewCard } from '@base-ui/react/preview-card';
import type { ReactNode } from 'react';

import type { HoverCardHandle } from './createHoverCardHandle';
import styles from './HoverCard.module.css';

/** The space between the card and its trigger, in pixels. */
const OFFSET = 4;

interface HoverCardProps<Payload> {
	/** What the card shows for the payload of the trigger under the pointer. */
	readonly children: (payload: Payload) => ReactNode;
	/** The triggers that show the card. */
	readonly handle: HoverCardHandle<Payload>;
	/** The side of the trigger the card shows on while there is room. */
	readonly side: 'bottom' | 'left' | 'right' | 'top';
}

/**
 * A card of what the pointer rests on, as VS Code's hover is: it lies over every surface and stays
 * while the pointer is on it, so its links and buttons are in reach.
 */
export function HoverCard<Payload>({ children, handle, side }: HoverCardProps<Payload>): ReactNode {
	return (
		<PreviewCard.Root handle={handle}>
			{({ payload }) =>
				payload === undefined ? null : (
					<PreviewCard.Portal>
						<PreviewCard.Positioner
							align='start'
							alignOffset={OFFSET}
							className={styles['positioner']}
							side={side}
							sideOffset={OFFSET}
						>
							<PreviewCard.Popup className={styles['popup']} data-slot='hover-card'>
								{children(payload)}
							</PreviewCard.Popup>
						</PreviewCard.Positioner>
					</PreviewCard.Portal>
				)
			}
		</PreviewCard.Root>
	);
}
