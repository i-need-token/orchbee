import { PreviewCard } from '@base-ui/react/preview-card';
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type FocusEvent,
	type KeyboardEvent,
	type ReactNode,
} from 'react';

import { keepFocusFromButtons } from '../hover-card';
import { usePopupContainer } from '../popup-container-provider';
import styles from './AnchoredHoverCard.module.css';

/** Where a card shows, measured each time the card is placed. */
export interface HoverCardAnchor {
	/** The element the place is in, which the card follows as it scrolls. */
	readonly contextElement: Element;
	readonly getBoundingClientRect: () => {
		readonly bottom: number;
		readonly height: number;
		readonly left: number;
		readonly right: number;
		readonly top: number;
		readonly width: number;
		readonly x: number;
		readonly y: number;
	};
}

interface AnchoredHoverCardProps {
	readonly anchor: HoverCardAnchor;
	readonly children: ReactNode;
	/** Whether the card takes the keys as it opens, as one the keyboard asked for does. */
	readonly focused: boolean;
	/**
	 * A `card` the pointer moves onto; a `sheet`, a card that starts where its anchor does, whose
	 * content reaches its edges and is cut rather than scrolled where the window has no room; or
	 * `text`, which the pointer passes through.
	 */
	readonly kind: 'card' | 'sheet' | 'text';
	readonly open: boolean;
	/** The side of the anchor the card shows on while there is room. */
	readonly side: 'bottom' | 'left' | 'right' | 'top';
	/**
	 * The person is done with the card: they pressed outside it or a key that nothing took, or went on
	 * to another part of the window or to another window. Keep the function stable.
	 */
	readonly onClose: () => void;
	/** The pointer came onto the card, or left it. */
	readonly onPointerInside: (inside: boolean) => void;
}

/** The space between a card and its anchor, in pixels; text touches its own. */
const OFFSET = 4;

/** What Tab moves between inside a card. */
const TABBABLE =
	'a[href], button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])';

const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Alt', 'AltGraph', 'Control', 'Meta', 'Shift']);

/** Moves the keys to the card's next part, round from the last to the first. */
function moveToNextPart(event: KeyboardEvent<HTMLElement>): void {
	event.preventDefault();
	const parts = [...event.currentTarget.querySelectorAll<HTMLElement>(TABBABLE)];
	const { activeElement } = event.currentTarget.ownerDocument;
	const current = parts.findIndex((part) => part === activeElement);
	const next = event.shiftKey ? Math.max(current, 0) - 1 : current + 1;
	parts.at(next % parts.length)?.focus();
}

/**
 * The hover card of a list that shows one for all its rows: the list says where it shows and opens
 * and closes it. One the keyboard asked for has the keys while it is open, and Tab stays inside it.
 * As it goes it gives the keys it has back to what had them.
 */
export function AnchoredHoverCard({
	anchor,
	children,
	focused,
	kind,
	open,
	side,
	onClose,
	onPointerInside,
}: AnchoredHoverCardProps): ReactNode {
	const container = usePopupContainer();
	// The card's element arrives after it opens, with the portal that holds it.
	const [popup, setPopup] = useState<HTMLElement | null>(null);
	const focusedBefore = useRef<HTMLElement | null>(null);
	useLayoutEffect(() => {
		if (popup === null) return;
		if (open && focused) popup.focus({ preventScroll: true });
		if (!open && popup.contains(popup.ownerDocument.activeElement)) {
			focusedBefore.current?.focus({ preventScroll: true });
		}
	}, [anchor, focused, open, popup]);
	useEffect(() => {
		const view = popup?.ownerDocument.defaultView;
		if (!open || popup === null || !view) return undefined;
		const closeOnKey = (event: globalThis.KeyboardEvent): void => {
			if (!event.defaultPrevented && !MODIFIER_KEYS.has(event.key)) onClose();
		};
		const closeOnFocus = ({ target }: globalThis.FocusEvent): void => {
			if (!(target instanceof Node && popup.contains(target))) onClose();
		};
		const { document } = view;
		document.addEventListener('keydown', closeOnKey);
		document.addEventListener('focusin', closeOnFocus);
		view.addEventListener('blur', onClose);
		return () => {
			document.removeEventListener('keydown', closeOnKey);
			document.removeEventListener('focusin', closeOnFocus);
			view.removeEventListener('blur', onClose);
		};
	}, [onClose, open, popup]);
	const onFocus = ({ currentTarget, relatedTarget }: FocusEvent): void => {
		if (relatedTarget instanceof HTMLElement && !currentTarget.contains(relatedTarget)) {
			focusedBefore.current = relatedTarget;
		}
	};
	// The list holds the card among its own parts, and its keys and menu are not the card's.
	const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
		event.stopPropagation();
		if (event.key === 'Tab') moveToNextPart(event);
		// A card's other keys scroll it or are its parts'; text has no use for any.
		else if (event.key === 'Escape' || (kind === 'text' && !MODIFIER_KEYS.has(event.key)))
			onClose();
	};
	return (
		<PreviewCard.Root
			open={open}
			onOpenChange={(next) => {
				if (!next) onClose();
			}}
		>
			<PreviewCard.Portal container={container}>
				<PreviewCard.Positioner
					align='start'
					alignOffset={kind === 'card' ? OFFSET : 0}
					anchor={anchor}
					className={styles['positioner']}
					collisionAvoidance={{ align: 'shift', side: 'flip' }}
					data-kind={kind}
					side={side}
					sideOffset={kind === 'text' ? 0 : OFFSET}
				>
					<PreviewCard.Popup
						className={styles['popup']}
						data-kind={kind}
						data-slot='hover-card'
						ref={setPopup}
						role={kind === 'text' ? 'tooltip' : undefined}
						onContextMenu={(event) => event.stopPropagation()}
						onFocus={onFocus}
						onKeyDown={onKeyDown}
						onMouseDown={keepFocusFromButtons}
						onPointerEnter={() => onPointerInside(true)}
						onPointerLeave={() => onPointerInside(false)}
					>
						{children}
					</PreviewCard.Popup>
				</PreviewCard.Positioner>
			</PreviewCard.Portal>
		</PreviewCard.Root>
	);
}
