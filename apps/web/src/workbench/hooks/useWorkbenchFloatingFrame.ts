import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileBarPosition } from '../../file-bar';
import {
	readFloatingFramePipPosition,
	readFloatingFramePipSize,
	writeFloatingFramePipPosition,
	writeFloatingFramePipSize,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
	type FloatingFramePipStorage,
	type FloatingFrameRegionElements,
	type FloatingFrameTier,
} from '../../floating-frame';
import { findWorkbenchWorkspace } from '../../project-workspace';
import type { WorkbenchTerminalPathDrops } from '../file-bar-host/WorkbenchTerminalPathDrops';
import type { WorkbenchFocusRegion } from '../model/resolveWorkbenchFocusTarget';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchFloatingFrame,
	WorkbenchFloatingFrameLayout,
} from '../types/workbench-floating-frame';
import { resolveActiveTerminalPresentationId } from '../utils/resolveActiveTerminalPresentationId';
import { resolveWorkbenchFocusRegionFromTarget } from '../utils/workbench-focus-dom';

const DOCKED_AREA = '[data-slot="workbench-docked-area"]';
/** What lies over the layout: the frame itself, and the Peek above it. */
const IN_FRONT = '[data-slot="floating-frame"], [data-slot="workbench-web-peek-layer"]';

interface UseWorkbenchFloatingFrameOptions {
	/**
	 * Whether the File Bar shows docked beside the terminal area, where only the full tier covers it;
	 * opened over the terminal area, it takes the place every tier covers, so the keys entering it
	 * shrink the frame, whose picture-in-picture it then covers.
	 */
	readonly fileBarDocked: boolean;
	/** Whether the File Bar shows over the terminal area. */
	readonly fileBarOverContent: boolean;
	readonly fileBarPosition: FileBarPosition;
	/** The frame over the shown Workspace's layout; null where none can show. */
	readonly frame: WorkbenchFloatingFrame | null;
	/** The Workbench root, which places the frame. */
	readonly rootReference: React.RefObject<HTMLElement | null>;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/** Whether the Sidebar shows docked, which left-expand covers. */
	readonly sidebarDocked: boolean;
	/** Where picture-in-picture's position and size persist, read once as the Workbench starts. */
	readonly storage: FloatingFramePipStorage | undefined;
	/** Drops of files on terminals, which the scrim passes to the terminal it covers. */
	readonly terminalPathDrops: WorkbenchTerminalPathDrops | undefined;
}

interface WorkbenchFloatingFrameView {
	/** Whether the open frame lies over an element, which then cannot take the keys without it shrinking. */
	readonly covers: (target: EventTarget | null) => boolean;
	readonly layout: WorkbenchFloatingFrameLayout;
	/** The Sidebar's panel, whose box left-expand covers. */
	readonly sidebarReference: React.RefObject<HTMLDivElement | null>;
	/** Takes the terminal area's element, whose box the default tier covers. */
	readonly terminalAreaReference: (element: HTMLDivElement | null) => void;
}

/**
 * Whether the open frame lies over a region at its tier. Every tier covers the terminal area and none
 * the 36px row the Tab Strip is in; left-expand adds the docked Sidebar, and full adds the docked
 * File Bar too. A Sidebar or File Bar that is not docked opens over the terminal area, which every
 * tier covers.
 */
function coversFocusRegion(
	tier: FloatingFrameTier,
	region: WorkbenchFocusRegion,
	sidebarDocked: boolean,
	fileBarDocked: boolean,
): boolean {
	switch (region) {
		case 'terminal':
			return true;
		case 'sidebar':
			return !sidebarDocked || tier !== 'default';
		case 'file-bar':
			return !fileBarDocked || tier === 'full';
		case 'file-overlay':
		case 'tab-strip':
			return false;
	}
}

/** Whether `target` is in a docked Area that starts below the terminal area's top, its Tab row too. */
function liesInLowerArea(target: Element, terminalArea: HTMLElement | null): boolean {
	const area = target.closest(DOCKED_AREA);
	return (
		area !== null &&
		terminalArea !== null &&
		area.getBoundingClientRect().top >= terminalArea.getBoundingClientRect().top
	);
}

/**
 * Lays out the frame over the shown Workspace's layout and keeps it out of the way of the keys: focus
 * moving into a place the open frame covers replaces what it covered, as region cycling into the
 * terminal does, so the frame shrinks and the keys stay where they went.
 */
export function useWorkbenchFloatingFrame({
	fileBarDocked,
	fileBarOverContent,
	fileBarPosition,
	frame,
	rootReference,
	runtime,
	sidebarDocked,
	storage,
	terminalPathDrops,
}: UseWorkbenchFloatingFrameOptions): WorkbenchFloatingFrameView {
	const sidebarReference = React.useRef<HTMLDivElement>(null);
	const [terminalArea, setTerminalArea] = React.useState<HTMLDivElement | null>(null);
	const regions = React.useMemo<FloatingFrameRegionElements>(
		() => ({ root: rootReference, sidebar: sidebarReference, terminalArea }),
		[rootReference, terminalArea],
	);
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
	const covers = useMemoizedFn((target: EventTarget | null): boolean => {
		const mode = frame?.getMode();
		if (mode?.kind !== 'open' || !(target instanceof Element)) return false;
		if (target.closest(IN_FRONT) !== null) return false;
		const region = resolveWorkbenchFocusRegionFromTarget(target);
		if (region === null) return false;
		return (
			coversFocusRegion(mode.tier, region, sidebarDocked, fileBarDocked) ||
			(region === 'tab-strip' && liesInLowerArea(target, terminalArea))
		);
	});
	React.useEffect(() => {
		const root = rootReference.current;
		if (frame === null || root === null) return undefined;
		const onFocusIn = (event: FocusEvent): void => {
			if (covers(event.target)) frame.dispatch({ type: 'terminal-replaced' });
		};
		root.addEventListener('focusin', onFocusIn);
		return () => root.removeEventListener('focusin', onFocusIn);
	}, [covers, frame, rootReference]);
	return {
		covers,
		layout: {
			fileBarPosition,
			movePip,
			pipPosition,
			pipSize,
			regions,
			resizePip,
			scrimDrop,
			sidebarDocked,
			underFileBar: fileBarOverContent,
		},
		sidebarReference,
		terminalAreaReference: setTerminalArea,
	};
}
