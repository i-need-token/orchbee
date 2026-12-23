import type { DesktopWindowPart, DesktopWindowResizeLoop } from '@orchbee/desktop-client-protocol';

import { searchResizingPart } from './searchResizingPart';

/** Fewer frames with a notice are a change that settles. */
const LOOP_FRAMES = 30;
/** How many of a loop's frames with a notice are looked at for its part. */
const SEARCHED_FRAMES = 10;
/** More frames than this without a notice end a run: a swing over several frames gives one in some. */
const QUIET_FRAMES = 5;
/** A loop that goes on is told this often, each time from where the last one ended. */
const TOLD_MILLISECONDS = 60_000;

/**
 * Returns what takes the browser's "ResizeObserver loop" notices, of which a frame gives one when an
 * observer's answer to a size changed a size again. One now and then is harmless; one upon the other
 * is a window that lays itself out for nothing until something else changes. Each such run is told as
 * one, with how many frames gave the notice, once it ended.
 */
export function countResizeLoops(
	targetWindow: Window,
	tell: (loop: DesktopWindowResizeLoop) => void,
): () => void {
	let endSearch: ((frames: number) => DesktopWindowPart) | null = null;
	let following = false;
	let frames = 0;
	let from = 0;
	let last = 0;
	let part: DesktopWindowPart = 'none';
	let quiet = 0;
	const nameLoop = (): void => {
		if (endSearch !== null) part = endSearch(frames - LOOP_FRAMES);
		endSearch = null;
	};
	const endRun = (): void => {
		nameLoop();
		if (frames >= LOOP_FRAMES) tell({ frames, milliseconds: Math.round(last - from), part });
		frames = 0;
		part = 'none';
	};
	// The window's edge or a divider that the person drags changes a size in every frame, which is no
	// loop, and may end one.
	targetWindow.addEventListener('resize', endRun);
	targetWindow.addEventListener(
		'pointermove',
		(event) => {
			if (event.buttons !== 0) endRun();
		},
		{ capture: true, passive: true },
	);
	// Runs before its frame is laid out, so the first call after a notice knows nothing of its frame.
	const follow = (): void => {
		quiet += 1;
		following = quiet <= QUIET_FRAMES;
		if (following) targetWindow.requestAnimationFrame(follow);
		else endRun();
	};
	return () => {
		last = targetWindow.performance.now();
		if (frames === 0) from = last;
		frames += 1;
		quiet = 0;
		if (frames === LOOP_FRAMES) endSearch = searchResizingPart(targetWindow.document);
		if (frames === LOOP_FRAMES + SEARCHED_FRAMES) nameLoop();
		if (last - from >= TOLD_MILLISECONDS) endRun();
		if (following) return;
		following = true;
		targetWindow.requestAnimationFrame(follow);
	};
}
