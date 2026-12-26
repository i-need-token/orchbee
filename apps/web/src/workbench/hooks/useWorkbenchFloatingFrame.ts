import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	floatingFramePipAside,
	floatingFramePipSize,
	measureFloatingFrameRegions,
	readFloatingFrameInsets,
	readFloatingFramePipPosition,
	readFloatingFramePipSize,
	writeFloatingFrameInsets,
	writeFloatingFramePipPosition,
	writeFloatingFramePipSize,
	type FloatingFrameBox,
	type FloatingFrameInsets,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
	type FloatingFrameRegionElements,
	type FloatingFrameStorage,
} from '../../floating-frame';
import { findWorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchTerminalPathDrops } from '../file-bar-host/WorkbenchTerminalPathDrops';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchFloatingFrame,
	WorkbenchFloatingFrameLayout,
} from '../types/workbench-floating-frame';
import { resolveActiveTerminalPresentationId } from '../utils/resolveActiveTerminalPresentationId';
import {
	listenForWorkbenchFocus,
	resolveWorkbenchFocusRegionFromTarget,
} from '../utils/workbench-focus-dom';
import { pipCornersByPreference } from '../utils/workbench-pip-corners';

/** What lies over the layout: the frame itself, and the Peek above it. */
const IN_FRONT = '[data-slot="floating-frame"], [data-slot="workbench-web-peek-layer"]';
/** What of the open frame lies over the layout: the frame, and the scrim that dims beneath it. */
const OVER_LAYOUT = ['[data-slot="floating-frame"]', '[data-slot="floating-frame-scrim"]'];

const SMALL_WINDOW = '[data-slot="floating-frame"][data-pip]';

interface UseWorkbenchFloatingFrameOptions {
	/** Changes with the docked layout, which can move what the frame lies over without resizing it. */
	readonly arrangement: string;
	/** The docked File Bar's element, which the frame leaves clear; null while it does not dock. */
	readonly fileBar: HTMLElement | null;
	/**
	 * Whether the File Bar shows over the terminal area, where the scrim lies beneath it: the keys
	 * entering it shrink the frame, whose picture-in-picture it then covers.
	 */
	readonly fileBarOverContent: boolean;
	/** The frame over the shown Workspace's layout; null where none can show. */
	readonly frame: WorkbenchFloatingFrame | null;
	/** The Workbench root, which places the frame. */
	readonly rootReference: React.RefObject<HTMLElement | null>;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/**
	 * Where the open frame's insets and picture-in-picture's position and size persist, read once as
	 * the Workbench starts.
	 */
	readonly storage: FloatingFrameStorage | undefined;
	/** Drops of files on terminals, which the scrim passes to the terminal it covers. */
	readonly terminalPathDrops: WorkbenchTerminalPathDrops | undefined;
}

interface WorkbenchFloatingFrameView {
	/** Whether the open frame lies over an element, which then cannot take the keys without it shrinking. */
	readonly covers: (target: EventTarget | null) => boolean;
	readonly layout: WorkbenchFloatingFrameLayout;
	/**
	 * Moves picture-in-picture off something under it that the person asks for, to a corner where
	 * `shareLeft` says that a box of the window leaves some of it; it stays where no corner does.
	 */
	readonly stepAside: (shareLeft: (box: DOMRectReadOnly) => number) => void;
	/** Takes the terminal area's element, whose box the scrim dims. */
	readonly terminalAreaReference: (element: HTMLDivElement | null) => void;
}

/** Whether two boxes share some of their area. */
function overlap(first: DOMRect, second: DOMRect): boolean {
	return (
		first.left < second.right &&
		second.left < first.right &&
		first.top < second.bottom &&
		second.top < first.bottom
	);
}

/**
 * Lays out the frame over the shown Workspace's layout and keeps it out of the way of the keys: focus
 * moving into a place the open frame covers replaces what it covered, as region cycling into the
 * terminal does, so the frame shrinks and the keys stay where they went.
 */
export function useWorkbenchFloatingFrame({
	arrangement,
	fileBar,
	fileBarOverContent,
	frame,
	rootReference,
	runtime,
	storage,
	terminalPathDrops,
}: UseWorkbenchFloatingFrameOptions): WorkbenchFloatingFrameView {
	const [terminalArea, setTerminalArea] = React.useState<HTMLDivElement | null>(null);
	const regions = React.useMemo<FloatingFrameRegionElements>(
		() => ({ arrangement, fileBar, root: rootReference, terminalArea }),
		[arrangement, fileBar, rootReference, terminalArea],
	);
	// Every Workspace's frame opens where a resize last left one.
	const [openInsets, setOpenInsets] = React.useState<FloatingFrameInsets | null>(() =>
		readFloatingFrameInsets(storage),
	);
	const resizeOpen = useMemoizedFn((insets: FloatingFrameInsets | null) => {
		setOpenInsets(insets);
		writeFloatingFrameInsets(storage, insets);
	});
	// Every Workspace's picture-in-picture shows where a drag last left one, as large as a resize
	// last left one.
	const [pipPosition, setPipPosition] = React.useState<FloatingFramePipPosition | null>(() =>
		readFloatingFramePipPosition(storage),
	);
	const [pipSize, setPipSize] = React.useState<FloatingFramePipSize | null>(() =>
		readFloatingFramePipSize(storage),
	);
	const movePip = useMemoizedFn((position: FloatingFramePipPosition) => {
		setPipPosition(position);
		writeFloatingFramePipPosition(storage, position);
	});
	const resizePip = useMemoizedFn(
		(position: FloatingFramePipPosition, size: FloatingFramePipSize) => {
			movePip(position);
			setPipSize(size);
			writeFloatingFramePipSize(storage, size);
		},
	);
	const [pipGlideFrom, setPipGlideFrom] = React.useState<FloatingFrameBox | null>(null);
	const stepAside = useMemoizedFn((shareLeft: (box: DOMRectReadOnly) => number) => {
		const root = rootReference.current;
		const measured = measureFloatingFrameRegions(regions);
		const shown = root?.querySelector(SMALL_WINDOW)?.getBoundingClientRect();
		if (root === null || terminalArea === null || measured === null || shown === undefined) return;
		const origin = root.getBoundingClientRect();
		const aside = floatingFramePipAside(
			measured,
			pipSize,
			pipCornersByPreference(regions),
			({ height, left, top, width }) =>
				shareLeft(new DOMRectReadOnly(origin.left + left, origin.top + top, width, height)),
		);
		if (aside === null) return;
		setPipGlideFrom({
			height: shown.height,
			left: shown.left - origin.left,
			top: shown.top - origin.top,
			width: shown.width,
		});
		if (pipSize === null) movePip(aside.position);
		else resizePip(aside.position, floatingFramePipSize(aside.box));
	});
	const coveredTerminal = useMemoizedFn((): string | null => {
		const state = runtime.getSnapshot();
		const workspace =
			state.activeLocation.kind === 'workspace'
				? findWorkbenchWorkspace(state, state.activeLocation.workspaceId)
				: undefined;
		return workspace === undefined
			? null
			: resolveActiveTerminalPresentationId(
					runtime,
					runtime.getTerminalContext(runtime.getCurrentDockedArea(workspace)),
				);
	});
	// Typing into the terminal replaces what the frame covered, so the frame shrinks out of its way.
	const uncoverTerminal = useMemoizedFn(() => frame?.dispatch({ type: 'terminal-replaced' }));
	const scrimDrop = React.useMemo(
		() => terminalPathDrops?.currentTerminalTarget(coveredTerminal, uncoverTerminal) ?? null,
		[coveredTerminal, terminalPathDrops, uncoverTerminal],
	);
	// The open frame lies over what it or its scrim shares any of its box with: everything in the
	// terminal area but the docked File Bar, which the scrim leaves out, and that or the Sidebar where
	// a resize or Expand took the frame over them; the 36px row stays clear.
	const covers = useMemoizedFn((target: EventTarget | null): boolean => {
		const mode = frame?.getMode();
		if (mode?.kind !== 'open' || !(target instanceof Element)) return false;
		if (target.closest(IN_FRONT) !== null) return false;
		if (resolveWorkbenchFocusRegionFromTarget(target) === null) return false;
		const box = target.getBoundingClientRect();
		return OVER_LAYOUT.some((selector) => {
			const over = rootReference.current?.querySelector(selector);
			if (over === null || over === undefined) return false;
			if (over.hasAttribute('data-gap') && fileBar?.contains(target) === true) return false;
			return overlap(over.getBoundingClientRect(), box);
		});
	});
	React.useEffect(() => {
		const root = rootReference.current;
		if (frame === null || root === null) return undefined;
		// Where a choice of a menu opened the frame, as Move to Floating Window does, the closing menu
		// gives the keys back to what the frame now covers; the frame stays, and the keys follow what
		// moved.
		return listenForWorkbenchFocus(root.ownerDocument, (event, givenBack) => {
			if (!givenBack && covers(event.target)) frame.dispatch({ type: 'terminal-replaced' });
		});
	}, [covers, frame, rootReference]);
	return {
		covers,
		layout: {
			movePip,
			openInsets,
			pipGlideFrom,
			pipPosition,
			pipSize,
			regions,
			resizeOpen,
			resizePip,
			scrimDrop,
			underFileBar: fileBarOverContent,
		},
		stepAside,
		terminalAreaReference: setTerminalArea,
	};
}
