import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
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
	fileOverlayPipPosition,
	moveFileOverlayPip,
	type FileOverlayBox,
	type FileOverlayPipPosition,
	type FileOverlayRegions,
} from '../../../../../../../model';
import {
	useFileOverlayHostAskRow,
	useFileOverlayHostCommands,
	useFileOverlayHostDispatch,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostFocusTerminal,
	useFileOverlayHostShortcutLabels,
} from '../../../../contexts/file-overlay-host-store';
import { useFileOverlayPipGesture } from '../../hooks/useFileOverlayPipGesture';
import { FileOverlayPipTitle } from './components/file-overlay-pip-title/FileOverlayPipTitle';
import { forwardFileOverlayPipWheel } from './utils/forwardFileOverlayPipWheel';
import styles from './FileOverlayPip.module.css';

interface FileOverlayPipProps {
	/** Where picture-in-picture shows. */
	readonly box: FileOverlayBox;
	/** The frame's content beneath the shield, which hears the wheel turned over it. */
	readonly contentReference: RefObject<HTMLElement | null>;
	/** The frame, which a drag moves. */
	readonly frameReference: RefObject<HTMLElement | null>;
	/** Keeps where a drag left picture-in-picture. */
	readonly move: (position: FileOverlayPipPosition) => void;
	/** What the overlay lies over, which bounds a drag. */
	readonly regions: FileOverlayRegions;
}

/**
 * Picture-in-picture's title and click shield over the frame's content, which shows through below
 * the title. The whole of picture-in-picture is one button, which the title describes: a click, Enter
 * or Space shows the overlay again at its tier with the keys in the active tab, a drag past the Tab
 * Strip's threshold moves it, and the wheel scrolls the content beneath. Its close control is a
 * separate button at the title's end beside the shield's own Restore mark, both shown on hover and
 * focus. Shrinking gives keys left in the row or the content to the current terminal, as when another
 * Tab replaces the terminal behind the overlay; an ask for the keys while the overlay stays shrunk
 * gives them to the shield.
 */
export function FileOverlayPip({
	box,
	contentReference,
	frameReference,
	move,
	regions,
}: FileOverlayPipProps): ReactNode {
	const intl = useOrchbeeIntl();
	const dispatch = useFileOverlayHostDispatch();
	const focusRequest = useFileOverlayHostFocusRequest();
	const askRow = useFileOverlayHostAskRow();
	const focusTerminal = useFileOverlayHostFocusTerminal();
	const returnFocus = useMemoizedFn(() => focusTerminal());
	const shieldReference = useRef<HTMLButtonElement>(null);
	const titleId = useId();
	const gesture = useFileOverlayPipGesture({ box, frameReference, regions });
	const drag = useMemoizedFn((event: PointerEvent<HTMLButtonElement>) => {
		gesture.follow(event, {
			boxAt: moveFileOverlayPip,
			keep: (current, landed) => move(fileOverlayPipPosition(current, landed)),
			kind: 'move',
		});
	});
	// The row hides and the content goes out of reach as picture-in-picture arrives.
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
		// The shield goes as the overlay shows, so the row's tab takes the keys, which then acts,
		// whichever tab was the active one.
		askRow();
	});
	const forwardWheel = useMemoizedFn((event: WheelEvent<HTMLButtonElement>) => {
		const content = contentReference.current;
		if (content !== null) forwardFileOverlayPipWheel(content, event.nativeEvent);
	});
	const label = intl.formatMessage(fileOverlayMessages.restorePip);
	return (
		<div className={styles['root']} data-slot='file-overlay-pip'>
			<div className={styles['title']}>
				<FileOverlayPipTitle id={titleId} />
			</div>
			<button
				aria-describedby={titleId}
				aria-label={label}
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
						{label}
					</TooltipContent>
				</Tooltip>
			</button>
			<FileOverlayPipClose />
		</div>
	);
}

/** Picture-in-picture's own close control, a second button beside the shield that closes every tab. */
function FileOverlayPipClose(): ReactNode {
	const intl = useOrchbeeIntl();
	const commands = useFileOverlayHostCommands();
	const shortcutLabels = useFileOverlayHostShortcutLabels();
	const label = intl.formatMessage(fileOverlayMessages.closeOverlay);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-label={label}
						className={styles['close']}
						data-slot='file-overlay-pip-close'
						type='button'
						onClick={commands.closeOverlay}
					/>
				}
			>
				<ProductIcon name='close' />
			</TooltipTrigger>
			<TooltipContent align='end' side='bottom'>
				{label}
				{shortcutLabels.closeOverlay === undefined ? null : (
					<Kbd>{shortcutLabels.closeOverlay}</Kbd>
				)}
			</TooltipContent>
		</Tooltip>
	);
}
