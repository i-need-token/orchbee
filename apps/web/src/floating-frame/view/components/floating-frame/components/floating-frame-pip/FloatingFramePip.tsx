import { useMemoizedFn } from '@orchbee/foundation/react';
import { Kbd, ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import {
	useId,
	useLayoutEffect,
	useRef,
	type PointerEvent,
	type ReactNode,
	type RefObject,
	type WheelEvent,
} from 'react';

import {
	floatingFramePipPosition,
	moveFloatingFramePip,
	type FloatingFrameBox,
	type FloatingFrameModeEvent,
	type FloatingFramePipPosition,
	type FloatingFrameRegions,
} from '../../../../../model';
import type {
	FloatingFrameClose,
	FloatingFrameFocusRequest,
} from '../../../../floating-frame-contract';
import { useFloatingFramePipGesture } from '../../hooks/useFloatingFramePipGesture';
import { forwardFloatingFramePipWheel } from './utils/forwardFloatingFramePipWheel';
import styles from './FloatingFramePip.module.css';

interface FloatingFramePipProps {
	/** Where picture-in-picture shows. */
	readonly box: FloatingFrameBox;
	readonly close: FloatingFrameClose;
	/** The frame's content beneath the shield that hears the wheel turned over it; null for none. */
	readonly contentReference: RefObject<HTMLElement | null> | null;
	readonly dispatch: (event: FloatingFrameModeEvent) => void;
	/** Gives the keys to what the frame shows, once it shows as a frame again. */
	readonly focusContent: () => void;
	readonly focusRequest: FloatingFrameFocusRequest;
	/** Gives the keys to the terminal behind the frame. */
	readonly focusTerminal: () => void;
	/** The frame, which a drag moves. */
	readonly frameReference: RefObject<HTMLElement | null>;
	/** Keeps where a drag left picture-in-picture. */
	readonly move: (position: FloatingFramePipPosition) => void;
	/** What the frame lies over, which bounds a drag. */
	readonly regions: FloatingFrameRegions;
	/** The name of the button picture-in-picture is. */
	readonly restoreLabel: string;
	/** What the frame shows, told as its tab tells it. */
	readonly title: ReactNode;
}

/**
 * Picture-in-picture's title and click shield over the frame's content, which shows through below
 * the title. The whole of picture-in-picture is one button, which the title describes: a click, Enter
 * or Space shows the frame again at its tier with the keys in what it shows, a drag past the Tab
 * Strip's threshold moves it, and the wheel scrolls the content beneath. Its close control is a
 * separate button at the title's end beside the shield's own Restore mark, both shown on hover and
 * focus. Shrinking gives keys left in the frame to the current terminal, as when another Tab replaces
 * the terminal behind it; an ask for the keys while the frame stays shrunk gives them to the shield.
 */
export function FloatingFramePip({
	box,
	close,
	contentReference,
	dispatch,
	focusContent,
	focusRequest,
	focusTerminal,
	frameReference,
	move,
	regions,
	restoreLabel,
	title,
}: FloatingFramePipProps): ReactNode {
	const returnFocus = useMemoizedFn(() => focusTerminal());
	const shieldReference = useRef<HTMLButtonElement>(null);
	const titleId = useId();
	const gesture = useFloatingFramePipGesture({ box, frameReference, regions });
	const drag = useMemoizedFn((event: PointerEvent<HTMLButtonElement>) => {
		gesture.follow(event, {
			boxAt: moveFloatingFramePip,
			keep: (current, landed) => move(floatingFramePipPosition(current, landed)),
			kind: 'move',
		});
	});
	// The rows hide and the content goes out of reach as picture-in-picture arrives.
	useLayoutEffect(() => {
		const frame = frameReference.current;
		if (frame !== null && frame.contains(document.activeElement)) returnFocus();
	}, [frameReference, returnFocus]);
	useLayoutEffect(() => {
		const shield = shieldReference.current;
		if (focusRequest.count === 0 || shield === null || !focusRequest.take()) return;
		shield.focus({ preventScroll: true });
	}, [focusRequest]);
	const restore = useMemoizedFn(() => {
		if (gesture.moved()) return;
		dispatch({ type: 'pip-restored' });
		// The shield goes as the frame shows, so what the frame shows takes the keys.
		focusContent();
	});
	const forwardWheel = useMemoizedFn((event: WheelEvent<HTMLButtonElement>) => {
		const content = contentReference?.current ?? null;
		if (content !== null) forwardFloatingFramePipWheel(content, event.nativeEvent);
	});
	return (
		<div className={styles['root']} data-slot='floating-frame-pip'>
			<div className={styles['title']} id={titleId}>
				{title}
			</div>
			<button
				aria-describedby={titleId}
				aria-label={restoreLabel}
				className={styles['shield']}
				type='button'
				onClick={restore}
				onPointerDown={drag}
				onWheel={forwardWheel}
				ref={shieldReference}
			>
				<Tooltip>
					{/* Only a mark of what the shield does, which names it already. */}
					<TooltipTrigger render={<span aria-hidden='true' className={styles['restore']} />}>
						<ProductIcon name='open-in-window' />
					</TooltipTrigger>
					<TooltipContent align='end' side='bottom'>
						{restoreLabel}
					</TooltipContent>
				</Tooltip>
			</button>
			<Tooltip>
				<TooltipTrigger
					render={
						<button
							aria-label={close.label}
							className={styles['close']}
							data-slot='floating-frame-pip-close'
							type='button'
							onClick={close.run}
						/>
					}
				>
					<ProductIcon name='close' />
				</TooltipTrigger>
				<TooltipContent align='end' side='bottom'>
					{close.label}
					{close.shortcut === undefined ? null : <Kbd>{close.shortcut}</Kbd>}
				</TooltipContent>
			</Tooltip>
		</div>
	);
}
