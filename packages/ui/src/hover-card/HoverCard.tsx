import { PreviewCard } from '@base-ui/react/preview-card';
import { useRef, type FocusEvent, type ReactNode } from 'react';

import { usePopupContainer } from '../popup-container-provider';
import type { HoverCardHandle } from './createHoverCardHandle';
import { keepFocusFromButtons } from './utils/keepFocusFromButtons';
import styles from './HoverCard.module.css';

/** The space between the card and its trigger, in pixels. */
const OFFSET = 4;

interface HoverCardProps<Payload> {
	/** What the card shows for the payload of the trigger under the pointer. */
	readonly children: (payload: Payload) => ReactNode;
	/** The triggers that show the card. */
	readonly handle: HoverCardHandle<Payload>;
	/**
	 * A `card` that keeps its content from its edges and scrolls it, or a `sheet` whose content reaches
	 * them, sets the size and scrolls by itself.
	 */
	readonly kind?: 'card' | 'sheet' | undefined;
	/** The side of the trigger the card shows on while there is room. */
	readonly side: 'bottom' | 'left' | 'right' | 'top';
}

/**
 * A card of what the pointer rests on, as VS Code's hover is: it lies over every surface and stays
 * while the pointer is on it, so its links and buttons are in reach. As it goes it gives the keys a
 * press in it took back to what had them.
 */
export function HoverCard<Payload>({
	children,
	handle,
	kind = 'card',
	side,
}: HoverCardProps<Payload>): ReactNode {
	const container = usePopupContainer();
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
					<PreviewCard.Portal container={container}>
						<PreviewCard.Positioner
							align='start'
							alignOffset={OFFSET}
							className={styles['positioner']}
							side={side}
							sideOffset={OFFSET}
						>
							<PreviewCard.Popup
								className={styles['popup']}
								data-kind={kind}
								data-slot='hover-card'
								onFocus={onFocus}
								onMouseDown={keepFocusFromButtons}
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
