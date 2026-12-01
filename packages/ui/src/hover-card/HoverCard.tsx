import { PreviewCard } from '@base-ui/react/preview-card';
import { useRef, type FocusEvent, type MouseEvent, type ReactNode } from 'react';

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

/** A press on one of the card's buttons leaves the keys, which would go with the button. */
function keepFocus(event: MouseEvent): void {
	if (event.target instanceof Element && event.target.closest('button') !== null) {
		event.preventDefault();
	}
}

/**
 * A card of what the pointer rests on, as VS Code's hover is: it lies over every surface and stays
 * while the pointer is on it, so its links and buttons are in reach. As it goes it gives the keys a
 * press in it took back to what had them.
 */
export function HoverCard<Payload>({ children, handle, side }: HoverCardProps<Payload>): ReactNode {
	const popupReference = useRef<HTMLDivElement>(null);
	const focusedBefore = useRef<HTMLElement | null>(null);
	const onFocus = ({ currentTarget, relatedTarget }: FocusEvent): void => {
		if (relatedTarget instanceof HTMLElement && !currentTarget.contains(relatedTarget)) {
			focusedBefore.current = relatedTarget;
		}
	};
	const onOpenChange = (open: boolean): void => {
		const popup = popupReference.current;
		if (open || popup?.contains(popup.ownerDocument.activeElement) !== true) return;
		focusedBefore.current?.focus({ preventScroll: true });
	};
	return (
		<PreviewCard.Root handle={handle} onOpenChange={onOpenChange}>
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
							<PreviewCard.Popup
								className={styles['popup']}
								data-slot='hover-card'
								onFocus={onFocus}
								onMouseDown={keepFocus}
								ref={popupReference}
							>
								{children(payload)}
							</PreviewCard.Popup>
						</PreviewCard.Positioner>
					</PreviewCard.Portal>
				)
			}
		</PreviewCard.Root>
	);
}
