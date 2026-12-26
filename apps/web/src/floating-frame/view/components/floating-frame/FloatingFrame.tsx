import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { runningPointerDrags } from '../../../../pointer-drag';
import {
	floatingFrameOpenBox,
	floatingFramePipBox,
	floatingFramePipOfferBox,
	floatingFramePipPosition,
	floatingFramePipSize,
	resizeFloatingFrame,
	resizeFloatingFramePip,
	type FloatingFrameBox,
	type FloatingFrameMode,
	type FloatingFrameModeEvent,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
	type FloatingFrameRegions,
} from '../../../model';
import type { FloatingFrameRegionElements } from '../../../utils';
import type { FloatingFrameClose, FloatingFrameFocusRequest } from '../../floating-frame-contract';
import { useFloatingFrameRegions } from '../../../hooks';
import { FloatingFrameContent } from './components/floating-frame-content/FloatingFrameContent';
import { FloatingFrameEdges } from './components/floating-frame-edges/FloatingFrameEdges';
import { FloatingFramePip } from './components/floating-frame-pip/FloatingFramePip';
import { useFloatingFrameCompactEditors } from './hooks/useFloatingFrameCompactEditors';
import { useFloatingFrameEscape } from './hooks/useFloatingFrameEscape';
import { useFloatingFrameMotion } from './hooks/useFloatingFrameMotion';
import styles from './FloatingFrame.module.css';

interface FloatingFrameProps {
	/**
	 * The frame's rows and content, which it keeps mounted whichever way it shows. Picture-in-picture
	 * shows the content below its title, so they hide their rows meanwhile.
	 */
	readonly children: React.ReactNode;
	readonly close: FloatingFrameClose;
	/**
	 * Whether picture-in-picture lays the content out at its own size, where its editors and images
	 * turn compact; false where it shows a picture of the content at the size it has in the open
	 * frame, so that nothing lays out as the frame shrinks or grows.
	 */
	readonly contentLaysOutSmall?: boolean | undefined;
	/**
	 * The content that hears the wheel turned over picture-in-picture. Null where what it shows does
	 * not scroll under the wheel there, as a terminal's picture.
	 */
	readonly contentReference: React.RefObject<HTMLElement | null> | null;
	readonly dispatch: (event: FloatingFrameModeEvent) => void;
	/** Whether a drag over the frame would drop on the whole of it, which lights it up. */
	readonly dropLit?: boolean | undefined;
	/**
	 * The place of the closed frame that a running drag can drop into, with what it shows there and
	 * whether a release now would: half of picture-in-picture, which grows to the whole of it for that.
	 * Null while no such drag runs.
	 */
	readonly dropPlace?: { readonly content: React.ReactNode; readonly lit: boolean } | null;
	/**
	 * The box picture-in-picture last left by itself, as it does to make room for what it lay over: it
	 * glides from there to where it now shows. Each new one glides once.
	 */
	readonly pipGlideFrom?: FloatingFrameBox | null | undefined;
	/** Gives the keys to what the frame shows, once picture-in-picture is restored. */
	readonly focusContent: () => void;
	/** The asks for the keys, which picture-in-picture's shield takes while it shows. */
	readonly focusRequest: FloatingFrameFocusRequest;
	/** Gives the keys to the terminal behind the frame, as Esc in picture-in-picture does. */
	readonly focusTerminal: () => void;
	/** Which frame this is, where several show in one place in turn, as each Workspace has its own. */
	readonly frameId: string;
	/**
	 * Whether the keys are in the layout beside the open frame, which stays where it is and shows
	 * quieter meanwhile, as a desktop window that is not the active one.
	 */
	readonly inactive?: boolean | undefined;
	/**
	 * Keeps where a move or a resize left the open frame, or null as a double click on a side or
	 * corner puts it back where a frame first stands.
	 */
	readonly keepOpen: (box: FloatingFrameBox | null) => void;
	/** The name of the region the frame is. */
	readonly label: string;
	readonly mode: FloatingFrameMode;
	/** Keeps where a drag left picture-in-picture. */
	readonly movePip: (position: FloatingFramePipPosition) => void;
	readonly onFocus?: React.FocusEventHandler<HTMLElement> | undefined;
	/** Hears the frame's element as it comes and goes. */
	readonly onFrame?: ((frame: HTMLElement | null) => void) | undefined;
	/** Where a move or a resize left the open frame; null opens it where a frame first stands. */
	readonly openBox: FloatingFrameBox | null;
	/** Where picture-in-picture shows; null places it at the terminal area's top right. */
	readonly pipPosition: FloatingFramePipPosition | null;
	/** How large picture-in-picture shows; null lets the terminal area's size decide. */
	readonly pipSize: FloatingFramePipSize | null;
	/** What picture-in-picture says it shows, with room at its end for the controls over it. */
	readonly pipTitle: React.ReactNode;
	readonly regions: FloatingFrameRegionElements;
	/** Keeps where and how large a resize left picture-in-picture. */
	readonly resizePip: (position: FloatingFramePipPosition, size: FloatingFramePipSize) => void;
	/** The name of picture-in-picture, whose activation shows the frame again. */
	readonly restoreLabel: string;
	/** Gives the keys back as the frame goes away with them, as when what it holds closes. */
	readonly returnFocus: () => void;
	/**
	 * Whether the running drag is one that drops into the frame as it shows small, where a place over
	 * picture in picture takes it: picture in picture then stays as it is rather than fading and
	 * letting the drag through.
	 */
	readonly takesDrag?: boolean | undefined;
	/**
	 * Whether the File Bar shows over the terminal area rather than docked, where it lies over the
	 * frame, open or shrunk, wherever they meet.
	 */
	readonly underFileBar: boolean;
}

/**
 * A frame over the Workbench, outside its layout, so the terminal area keeps its size: a region
 * landmark, never a dialog, since the rest of the window stays operable. It is a window within the
 * window: nothing dims under it, and only its shadow and its edge set it apart from the layout it
 * lies over, all of which stays operable beside it. A press beside it leaves it open. A drag on the
 * blank part of the row its content marks as its handle moves the open frame, and its sides and
 * corners resize it, anywhere below the 36px row, over the Sidebar and the File Bar too; a double
 * click on a side or corner puts it back where a frame first stands. Expanded, it neither moves nor
 * resizes. Shrunk, the same frame shows at picture-in-picture's box, so its content stays mounted,
 * under a title and a click shield. The frame moves from the one box to the other with what it
 * shows, so that the eye follows where it went, and comes back to the box it left. While a drag
 * inside the window runs, picture-in-picture fades and lets it through to the places beneath; files
 * dragged in from outside, which nothing beneath takes, still drop on it. A File Bar shown over the
 * terminal area covers it, and picture-in-picture shows again where it was once that File Bar closes.
 * Esc that nothing inside took shrinks the open frame, as its own picture-in-picture button does.
 * Closed, it shows nothing but the place where a running drag can drop into it, which opens it as
 * picture-in-picture there.
 */
export function FloatingFrame({
	children,
	close,
	contentLaysOutSmall = true,
	contentReference,
	dispatch,
	dropLit = false,
	dropPlace = null,
	focusContent,
	focusRequest,
	focusTerminal,
	frameId,
	inactive = false,
	keepOpen,
	label,
	mode,
	movePip,
	onFocus,
	onFrame,
	openBox,
	pipGlideFrom = null,
	pipPosition,
	pipSize,
	pipTitle,
	regions,
	resizePip,
	restoreLabel,
	returnFocus,
	takesDrag = false,
	underFileBar,
}: FloatingFrameProps): React.ReactNode {
	const { kind, tier } = mode;
	const shown = kind !== 'closed';
	const offers = !shown && dropPlace !== null;
	// The place a drag dropped into showed the frame there already, so it stands there at once.
	const [foreshown, setForeshown] = React.useState(false);
	const standsForeshown = shown ? foreshown : offers;
	if (standsForeshown !== foreshown) setForeshown(standsForeshown);
	const { end: endMotion, motion } = useFloatingFrameMotion(frameId, kind, pipGlideFrom);
	const measured = useFloatingFrameRegions(regions, shown || offers);
	// An ask the frame does not show for lapses, so that it cannot move the keys when it shows later.
	// While the frame shows, its content or picture-in-picture takes the ask.
	React.useLayoutEffect(() => {
		if (focusRequest.count > 0 && !shown) focusRequest.take();
	}, [focusRequest, shown]);
	// Only picture-in-picture lets a running drag through; the open frame ignores drags.
	const drags = runningPointerDrags(document);
	const pipDragThrough = (): boolean => kind === 'pip' && drags.runs();
	const dragsRun = React.useSyncExternalStore(drags.subscribe, pipDragThrough, pipDragThrough);
	const dragThrough = dragsRun && !takesDrag;
	const frameReference = React.useRef<HTMLElement | null>(null);
	const attachFrame = useMemoizedFn((frame: HTMLElement | null) => {
		const before = frameReference.current;
		frameReference.current = frame;
		onFrame?.(frame);
		// The focused element leaves with the frame, and the next keys would go nowhere. The frame and
		// what it holds are still in the document as it goes. A dismissal has given the terminal the
		// keys already, so it finds no focus left to return.
		if (frame === null && before?.contains(document.activeElement) === true) returnFocus();
	});
	const pip = kind === 'pip';
	const present = shown && measured !== null;
	useFloatingFrameEscape({ dispatch, focusTerminal, frameReference, present, shrunk: pip });
	useFloatingFrameCompactEditors(present && pip && contentLaysOutSmall ? contentReference : null);
	const keepLanded = useMemoizedFn((_current: FloatingFrameRegions, landed: FloatingFrameBox) => {
		keepOpen(landed);
	});
	const keepPip = useMemoizedFn((current: FloatingFrameRegions, landed: FloatingFrameBox) => {
		resizePip(floatingFramePipPosition(current, landed), floatingFramePipSize(landed));
	});
	const putBack = useMemoizedFn(() => keepOpen(null));
	if (measured === null) return null;
	const pipBox = floatingFramePipBox(measured, pipPosition, pipSize);
	if (!shown) {
		if (dropPlace === null) return null;
		const place = dropPlace.lit ? pipBox : floatingFramePipOfferBox(pipBox, pipPosition);
		return (
			<div className={styles['layer']} data-slot='floating-frame-layer'>
				<div
					className={styles['dropPlace']}
					data-lit={dropPlace.lit || undefined}
					key='drop-place'
					style={
						{
							'--ob-comp-floating-frame-block-size': `${place.height}px`,
							'--ob-comp-floating-frame-block-start': `${place.top}px`,
							'--ob-comp-floating-frame-inline-size': `${place.width}px`,
							'--ob-comp-floating-frame-inline-start': `${place.left}px`,
						} satisfies React.CSSProperties
					}
				>
					{dropPlace.content}
				</div>
			</div>
		);
	}
	const openAt = floatingFrameOpenBox(measured, tier, openBox);
	const box = pip ? pipBox : openAt;
	const largeOrSmall = pip ? openAt : pipBox;
	// The window below the 36px row, which the frame's sides and corners stay inside.
	const { terminal: below } = measured;
	const from = motion === 'glide' && pipGlideFrom !== null ? pipGlideFrom : largeOrSmall;
	// Each child keeps its place whichever mode shows, so the frame and its content stay mounted.
	return (
		<div
			className={styles['layer']}
			data-drag-through={dragThrough || undefined}
			data-mode={kind}
			data-slot='floating-frame-layer'
			data-tier={tier}
			data-under-file-bar={underFileBar || undefined}
			style={
				{
					'--ob-comp-floating-frame-cover-block-size': `${below.height}px`,
					'--ob-comp-floating-frame-cover-block-start': `${below.top}px`,
					'--ob-comp-floating-frame-block-size': `${box.height}px`,
					'--ob-comp-floating-frame-block-start': `${box.top}px`,
					'--ob-comp-floating-frame-inline-size': `${box.width}px`,
					'--ob-comp-floating-frame-inline-start': `${box.left}px`,
					'--ob-comp-floating-frame-from-block-offset': `${from.top - box.top}px`,
					'--ob-comp-floating-frame-from-block-size': `${from.height}px`,
					'--ob-comp-floating-frame-from-inline-offset': `${from.left - box.left}px`,
					'--ob-comp-floating-frame-from-inline-size': `${from.width}px`,
					'--ob-comp-floating-frame-open-block-size': `${openAt.height}px`,
					'--ob-comp-floating-frame-open-inline-size': `${openAt.width}px`,
				} satisfies React.CSSProperties
			}
		>
			<section
				aria-label={label}
				className={styles['frame']}
				data-drop-target={dropLit || undefined}
				data-foreshown={standsForeshown || undefined}
				data-inactive={inactive && !pip ? '' : undefined}
				data-motion={motion ?? undefined}
				data-pip={pip ? '' : undefined}
				data-slot='floating-frame'
				ref={attachFrame}
				// A press where nothing takes focus gives it to the open frame rather than leaving it in the
				// layout beside it; picture-in-picture's controls take their own.
				tabIndex={pip ? undefined : -1}
				onAnimationEnd={(event) => {
					if (event.target === event.currentTarget) endMotion();
				}}
				onFocus={onFocus}
			>
				<FloatingFrameContent
					box={openAt}
					frameReference={frameReference}
					keep={keepLanded}
					movable={!pip && tier !== 'full'}
					regions={measured}
				>
					{children}
				</FloatingFrameContent>
				{pip ? (
					<FloatingFramePip
						box={pipBox}
						close={close}
						contentReference={contentReference}
						dispatch={dispatch}
						focusContent={focusContent}
						focusRequest={focusRequest}
						focusTerminal={focusTerminal}
						frameReference={frameReference}
						move={movePip}
						regions={measured}
						restoreLabel={restoreLabel}
						title={pipTitle}
					/>
				) : null}
			</section>
			{/* Its sides and corners lie over its border, which the frame would clip. Expanded, it has none. */}
			{pip ? (
				<FloatingFrameEdges
					key='pip'
					box={pipBox}
					frameReference={frameReference}
					keep={keepPip}
					regions={measured}
					resizeAt={resizeFloatingFramePip}
				/>
			) : null}
			{!pip && tier !== 'full' ? (
				<FloatingFrameEdges
					key='open'
					box={openAt}
					frameReference={frameReference}
					keep={keepLanded}
					regions={measured}
					reset={putBack}
					resizeAt={resizeFloatingFrame}
				/>
			) : null}
		</div>
	);
}
