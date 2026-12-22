import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { runningPointerDrags, type PointerDropTarget } from '../../../../pointer-drag';
import {
	floatingFrameCover,
	floatingFrameInsets,
	floatingFrameOpenBox,
	floatingFramePipBox,
	floatingFramePipOfferBox,
	floatingFramePipPosition,
	floatingFramePipSize,
	resizeFloatingFrame,
	resizeFloatingFramePip,
	type FloatingFrameBox,
	type FloatingFrameInsets,
	type FloatingFrameMode,
	type FloatingFrameModeEvent,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
	type FloatingFrameRegions,
} from '../../../model';
import type { FloatingFrameRegionElements } from '../../../utils';
import type { FloatingFrameClose, FloatingFrameFocusRequest } from '../../floating-frame-contract';
import { useFloatingFrameDrop, useFloatingFrameRegions } from '../../../hooks';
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
	 * The content that picture-in-picture lays out at its own size: its editors and images turn
	 * compact there, and it hears the wheel turned over it. Null where picture-in-picture shows no
	 * more than a picture of the content.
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
	/** The name of the region the frame is. */
	readonly label: string;
	readonly mode: FloatingFrameMode;
	/** Keeps where a drag left picture-in-picture. */
	readonly movePip: (position: FloatingFramePipPosition) => void;
	readonly onFocus?: React.FocusEventHandler<HTMLElement> | undefined;
	/** Hears the frame's element as it comes and goes. */
	readonly onFrame?: ((frame: HTMLElement | null) => void) | undefined;
	/**
	 * Where a resize left the open frame, the same for every Workspace; null opens it inside the
	 * terminal area.
	 */
	readonly openInsets: FloatingFrameInsets | null;
	/** Where picture-in-picture shows; null places it at the terminal area's top right. */
	readonly pipPosition: FloatingFramePipPosition | null;
	/** How large picture-in-picture shows; null lets the terminal area's size decide. */
	readonly pipSize: FloatingFramePipSize | null;
	/** What picture-in-picture says it shows, with room at its end for the controls over it. */
	readonly pipTitle: React.ReactNode;
	readonly regions: FloatingFrameRegionElements;
	/** Keeps where a resize left the open frame, or null as a double click on a side puts it back. */
	readonly resizeOpen: (insets: FloatingFrameInsets | null) => void;
	/** Keeps where and how large a resize left picture-in-picture. */
	readonly resizePip: (position: FloatingFramePipPosition, size: FloatingFramePipSize) => void;
	/** The name of picture-in-picture, whose activation shows the frame again. */
	readonly restoreLabel: string;
	/** Gives the keys back as the frame goes away with them, as when what it holds closes. */
	readonly returnFocus: () => void;
	/** Takes drops on the scrim, for what it covers; null where nothing drops there. */
	readonly scrimDrop: PointerDropTarget | null;
	/**
	 * Whether the running drag is one that drops into the frame as it shows small, where a place over
	 * picture in picture takes it: picture in picture then stays as it is rather than fading and
	 * letting the drag through.
	 */
	readonly takesDrag?: boolean | undefined;
	/**
	 * Whether the File Bar shows over the terminal area rather than docked, where it covers the
	 * frame; showing it there shrinks the frame, so it covers picture-in-picture where they meet.
	 */
	readonly underFileBar: boolean;
}

/**
 * A frame over the Workbench, outside its layout, so the terminal area keeps its size: a region
 * landmark, never a dialog, since the rest of the window stays operable. While it is open, the scrim
 * dims the terminal area, which leaves the Sidebar and the docked File Bar operable, or expanded the
 * whole width below the 36px row. A Sidebar it lies over dims with it and stays operable. What drops
 * on the scrim drops on what it covers. The
 * open frame's sides and corners resize it anywhere below the 36px row, over the Sidebar and the File
 * Bar too, and a double click on one puts it back in its room. Shrunk, the same frame
 * shows at picture-in-picture's box with everything around it operable, so its content stays
 * mounted, under a title and a click shield, and the scrim fades out of the way. The frame moves from
 * the one box to the other with what it shows, so that the eye follows where it went. While a drag
 * inside the window runs, picture-in-picture fades and lets it through to the places beneath; files
 * dragged in from outside, which nothing beneath takes, still drop on it. A File Bar shown over the
 * terminal area covers it, and picture-in-picture shows again where it was once that File Bar closes.
 * Esc that nothing inside took shrinks the open frame. Closed, it shows nothing but the place where a
 * running drag can drop into it, which opens it as picture-in-picture there.
 */
export function FloatingFrame({
	children,
	close,
	contentReference,
	dispatch,
	dropLit = false,
	dropPlace = null,
	focusContent,
	focusRequest,
	focusTerminal,
	frameId,
	label,
	mode,
	movePip,
	onFocus,
	onFrame,
	openInsets,
	pipGlideFrom = null,
	pipPosition,
	pipSize,
	pipTitle,
	regions,
	resizeOpen,
	resizePip,
	restoreLabel,
	returnFocus,
	scrimDrop,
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
	const [scrim, setScrim] = React.useState<HTMLDivElement | null>(null);
	const scrimLit = useFloatingFrameDrop(scrimDrop, kind === 'open' ? scrim : null);
	// Only picture-in-picture lets a running drag through; the open frame ignores drags.
	const drags = runningPointerDrags(document);
	const pipDragThrough = (): boolean => kind === 'pip' && drags.runs();
	const dragsRun = React.useSyncExternalStore(drags.subscribe, pipDragThrough, pipDragThrough);
	const dragThrough = dragsRun && !takesDrag;
	// A press on the scrim shrinks the frame to picture-in-picture and gives the keys to what it was
	// over. The scrim is gone before the press's mousedown, which would land on the Workbench root and
	// blur that again, so the press is cancelled.
	const dismiss = useMemoizedFn((event: React.PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0) return;
		event.preventDefault();
		dispatch({ at: { x: event.clientX, y: event.clientY }, type: 'dismissed' });
	});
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
	useFloatingFrameCompactEditors(present && pip ? contentReference : null);
	const keepOpen = useMemoizedFn((current: FloatingFrameRegions, landed: FloatingFrameBox) => {
		resizeOpen(floatingFrameInsets(current, landed));
	});
	const keepPip = useMemoizedFn((current: FloatingFrameRegions, landed: FloatingFrameBox) => {
		resizePip(floatingFramePipPosition(current, landed), floatingFramePipSize(landed));
	});
	const putBack = useMemoizedFn(() => resizeOpen(null));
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
	const cover = floatingFrameCover(measured, tier);
	const openBox = floatingFrameOpenBox(measured, tier, openInsets);
	const gap = cover.gap ?? { height: 0, left: cover.left, top: cover.top, width: 0 };
	const overSidebar = !pip && tier !== 'full' && openBox.left < measured.sidebar;
	const box = pip ? pipBox : openBox;
	const largeOrSmall = pip ? openBox : pipBox;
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
					'--ob-comp-floating-frame-cover-block-size': `${cover.height}px`,
					'--ob-comp-floating-frame-cover-block-start': `${cover.top}px`,
					'--ob-comp-floating-frame-cover-inline-size': `${cover.width}px`,
					'--ob-comp-floating-frame-cover-inline-start': `${cover.left}px`,
					'--ob-comp-floating-frame-gap-block-end': `${gap.top + gap.height - cover.top}px`,
					'--ob-comp-floating-frame-gap-block-start': `${gap.top - cover.top}px`,
					'--ob-comp-floating-frame-gap-inline-end': `${gap.left + gap.width - cover.left}px`,
					'--ob-comp-floating-frame-gap-inline-start': `${gap.left - cover.left}px`,
					'--ob-comp-floating-frame-sidebar-inline-size': `${measured.sidebar}px`,
					'--ob-comp-floating-frame-block-size': `${box.height}px`,
					'--ob-comp-floating-frame-block-start': `${box.top}px`,
					'--ob-comp-floating-frame-inline-size': `${box.width}px`,
					'--ob-comp-floating-frame-inline-start': `${box.left}px`,
					'--ob-comp-floating-frame-from-block-offset': `${from.top - box.top}px`,
					'--ob-comp-floating-frame-from-block-size': `${from.height}px`,
					'--ob-comp-floating-frame-from-inline-offset': `${from.left - box.left}px`,
					'--ob-comp-floating-frame-from-inline-size': `${from.width}px`,
					'--ob-comp-floating-frame-open-block-size': `${openBox.height}px`,
					'--ob-comp-floating-frame-open-inline-size': `${openBox.width}px`,
				} satisfies React.CSSProperties
			}
		>
			<div
				aria-hidden='true'
				className={styles['scrim']}
				data-drop-target={scrimLit || undefined}
				data-gap={cover.gap === null ? undefined : ''}
				data-hidden={pip ? '' : undefined}
				data-slot='floating-frame-scrim'
				key='scrim'
				onPointerDown={dismiss}
				ref={setScrim}
			/>
			{overSidebar ? (
				<div aria-hidden='true' className={styles['sidebarDim']} key='sidebar-dim' />
			) : null}
			<section
				aria-label={label}
				className={styles['frame']}
				data-drop-target={dropLit || undefined}
				data-foreshown={standsForeshown || undefined}
				data-motion={motion ?? undefined}
				data-pip={pip ? '' : undefined}
				data-slot='floating-frame'
				ref={attachFrame}
				// A press where nothing takes focus keeps it in the open frame rather than letting the
				// covered terminal take it; picture-in-picture's controls take their own.
				tabIndex={pip ? undefined : -1}
				onAnimationEnd={(event) => {
					if (event.target === event.currentTarget) endMotion();
				}}
				onFocus={onFocus}
			>
				<div className={styles['content']}>{children}</div>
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
					box={openBox}
					frameReference={frameReference}
					keep={keepOpen}
					regions={measured}
					reset={putBack}
					resizeAt={resizeFloatingFrame}
				/>
			) : null}
		</div>
	);
}
