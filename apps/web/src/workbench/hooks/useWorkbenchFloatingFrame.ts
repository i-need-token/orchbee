import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileRecordStorage } from '../../file-session';
import {
	createFloatingFrameMode,
	floatingFrameClearOfFileBar,
	floatingFrameKeptBox,
	floatingFrameOpenBox,
	floatingFramePipAside,
	floatingFramePipSize,
	forgetFloatingFrameBoxes,
	measureFloatingFrameRegions,
	readFloatingFrameBoxes,
	readFloatingFramePipPosition,
	readFloatingFramePipSize,
	writeFloatingFrameBox,
	writeFloatingFramePipPosition,
	writeFloatingFramePipSize,
	type FloatingFrameBox,
	type FloatingFrameBoxes,
	type FloatingFrameMode,
	type FloatingFramePipPosition,
	type FloatingFramePipSize,
	type FloatingFrameRegionElements,
	type FloatingFrameStorage,
} from '../../floating-frame';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type {
	WorkbenchFloatingFrame,
	WorkbenchFloatingFrameLayout,
} from '../types/workbench-floating-frame';
import {
	findWorkbenchDockedAsk,
	isMostlyUnderWorkbenchFloatingFrame,
	pressesWorkbenchPageStillUnderFrame,
	resolveWorkbenchDockedAsk,
} from '../utils/workbench-floating-frame-dom';
import {
	isWorkbenchExclusiveFocusTarget,
	listenForWorkbenchFocus,
	resolveWorkbenchFocusRegionFromTarget,
} from '../utils/workbench-focus-dom';
import { pipCornersByPreference } from '../utils/workbench-pip-corners';

/** What lies over the layout: the frame itself, and the Peek above it. */
const IN_FRONT = '[data-slot="floating-frame"], [data-slot="workbench-web-peek-layer"]';

const SMALL_WINDOW = '[data-slot="floating-frame"][data-pip]';

const PANEL = '[data-slot="workbench-panel"]';

/** How a Workspace without a frame shows it. */
const NO_FRAME: FloatingFrameMode = createFloatingFrameMode();

function subscribeToNothing(): () => void {
	return () => {};
}

interface UseWorkbenchFloatingFrameOptions {
	/** Changes with the docked layout, which can move what the frame lies over without resizing it. */
	readonly arrangement: string;
	/** The docked File Bar's element; null while it does not dock. */
	readonly fileBar: HTMLElement | null;
	/** Whether the File Bar shows over the terminal area, where it lies over the frame, open or shrunk. */
	readonly fileBarOverContent: boolean;
	/** The frame over the shown Workspace's layout; null where none can show. */
	readonly frame: WorkbenchFloatingFrame | null;
	/**
	 * Where each Workspace's open frame keeps its place and size on this device; without it they are
	 * kept for this run alone.
	 */
	readonly recordStorage: FileRecordStorage | undefined;
	/** The Workbench root, which places the frame. */
	readonly rootReference: React.RefObject<HTMLElement | null>;
	/**
	 * Where picture-in-picture's position and size persist, the same for every Workspace, read once as
	 * the Workbench starts.
	 */
	readonly storage: FloatingFrameStorage | undefined;
	/** Which Workspace's keys are in the layout beside its frame, and the docked Areas requests name. */
	readonly windows: WorkbenchFloatingWindows;
	/** The shown Workspace, whose frame this is; null outside a Workspace. */
	readonly workspaceId: string | null;
	/** Every Workspace the window lists; one that leaves the list has its frame's place forgotten. */
	readonly workspaceIds: readonly string[];
}

interface WorkbenchFloatingFrameView {
	/**
	 * Whether the open frame lies over most of an element's Panel, or of the element where no Panel
	 * holds it: keys given back there would be given to something out of sight, so they go to what
	 * shows in front.
	 */
	readonly covers: (target: EventTarget | null) => boolean;
	readonly layout: WorkbenchFloatingFrameLayout;
	/**
	 * Moves picture-in-picture off something under it that the person asks for, to a corner where
	 * `shareLeft` says that a box of the window leaves some of it; it stays where no corner does.
	 */
	readonly stepAside: (shareLeft: (box: DOMRectReadOnly) => number) => void;
	/** Takes the terminal area's element, which the frame first stands in. */
	readonly terminalAreaReference: (element: HTMLDivElement | null) => void;
}

/** The open frames' places as this run has them, read from the record that keeps them. */
interface KeptBoxes {
	readonly boxes: FloatingFrameBoxes;
	readonly storage: FileRecordStorage | undefined;
}

function readKeptBoxes(storage: FileRecordStorage | undefined): KeptBoxes {
	return { boxes: readFloatingFrameBoxes(storage), storage };
}

/** The boxes once a Workspace's frame was left at `box`, or put back where a frame first stands. */
function withKeptBox(
	{ workspaces }: FloatingFrameBoxes,
	workspaceId: string,
	box: FloatingFrameBox | null,
): FloatingFrameBoxes {
	const next = new Map(workspaces);
	if (box === null) next.delete(workspaceId);
	else next.set(workspaceId, box);
	return { last: box, workspaces: next };
}

/**
 * Lays out the frame over the shown Workspace's layout. The open frame is a window within the window:
 * it stands where a move or a resize left it in its Workspace, kept on this device, and a Workspace
 * without a place of its own starts from the last one any Workspace kept. Nothing beside the frame
 * shrinks it. It gives way by itself, to picture in picture, only for what the person asks for that
 * lies mostly under it: a docked Panel that a press or the keys go to, what a docked Area shows as a
 * Tab of its row is pressed, a docked Area that a request names, as a jump to an Agent does, once it
 * is drawn, and the still of a docked web page it lies over any of, since a page cannot show under
 * it. As a file opened from the File Bar brings the frame up over the docked File Bar, the frame
 * moves the least distance that clears it, and shrinks only where moving cannot.
 */
export function useWorkbenchFloatingFrame({
	arrangement,
	fileBar,
	fileBarOverContent,
	frame,
	recordStorage,
	rootReference,
	storage,
	windows,
	workspaceId,
	workspaceIds,
}: UseWorkbenchFloatingFrameOptions): WorkbenchFloatingFrameView {
	const [terminalArea, setTerminalArea] = React.useState<HTMLDivElement | null>(null);
	const regions = React.useMemo<FloatingFrameRegionElements>(
		() => ({ arrangement, fileBar, root: rootReference, terminalArea }),
		[arrangement, fileBar, rootReference, terminalArea],
	);
	const [kept, setKept] = React.useState(() => readKeptBoxes(recordStorage));
	// The record arrives with the file session, after the Workbench.
	if (kept.storage !== recordStorage) setKept(readKeptBoxes(recordStorage));
	const openBox =
		workspaceId === null ? null : (kept.boxes.workspaces.get(workspaceId) ?? kept.boxes.last);
	const keepOpen = useMemoizedFn((box: FloatingFrameBox | null) => {
		if (workspaceId === null) return;
		const landed = box === null ? null : floatingFrameKeptBox(box);
		setKept((current) => ({
			...current,
			boxes: withKeptBox(current.boxes, workspaceId, landed),
		}));
		writeFloatingFrameBox(recordStorage, workspaceId, landed);
	});
	// Only a Workspace this window listed and then saw leave is gone; one that another Session's window
	// holds, or that has not arrived yet, keeps its place.
	const listed = React.useRef<{
		readonly ids: readonly string[];
		readonly storage: FileRecordStorage | undefined;
	} | null>(null);
	React.useEffect(() => {
		const before = listed.current;
		listed.current = { ids: workspaceIds, storage: recordStorage };
		if (before === null || before.storage !== recordStorage) return;
		const held = new Set(workspaceIds);
		const gone = before.ids.filter((id) => !held.has(id));
		if (gone.length === 0) return;
		forgetFloatingFrameBoxes(recordStorage, gone);
		setKept((current) => {
			const workspaces = new Map(current.boxes.workspaces);
			for (const id of gone) workspaces.delete(id);
			return { ...current, boxes: { ...current.boxes, workspaces } };
		});
	}, [recordStorage, workspaceIds]);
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
	const readMode = (): FloatingFrameMode => frame?.getMode() ?? NO_FRAME;
	const mode = React.useSyncExternalStore(
		frame?.subscribe ?? subscribeToNothing,
		readMode,
		readMode,
	);
	const readKeysBeside = (): boolean => workspaceId !== null && windows.keysBeside(workspaceId);
	const keysBeside = React.useSyncExternalStore(windows.subscribe, readKeysBeside, readKeysBeside);
	// Whether the person's last press or key outside a menu or a dialog was in the File Bar: what
	// then brings the frame up is something they opened from there.
	const inFileBar = React.useRef(false);
	React.useEffect(() => {
		const ownerDocument = rootReference.current?.ownerDocument;
		if (ownerDocument === undefined) return undefined;
		const note = (event: Event): void => {
			if (isWorkbenchExclusiveFocusTarget(event.target)) return;
			inFileBar.current = resolveWorkbenchFocusRegionFromTarget(event.target) === 'file-bar';
		};
		ownerDocument.addEventListener('pointerdown', note, true);
		ownerDocument.addEventListener('keydown', note, true);
		return () => {
			ownerDocument.removeEventListener('pointerdown', note, true);
			ownerDocument.removeEventListener('keydown', note, true);
		};
	}, [rootReference]);
	// A file opened from the File Bar that brings the frame up finds the docked File Bar clear of it:
	// the person works there. A frame they left large over the File Bar stays where they put it, and
	// so does one that comes back as its Workspace shows again.
	const shown = React.useRef<{
		readonly kind: FloatingFrameMode['kind'];
		readonly workspaceId: string | null;
	} | null>(null);
	React.useLayoutEffect(() => {
		const before = shown.current;
		shown.current = { kind: mode.kind, workspaceId };
		if (before === null || before.workspaceId !== workspaceId) return;
		if (mode.kind !== 'open' || before.kind === 'open' || !inFileBar.current) return;
		const measured = measureFloatingFrameRegions(regions);
		if (frame === null || measured === null) return;
		// Expanded, it would lie over the whole of the File Bar.
		frame.dispatch({ type: 'file-bar-control-activated' });
		const box = floatingFrameOpenBox(measured, 'default', openBox);
		const clear = floatingFrameClearOfFileBar(measured, box);
		if (clear !== box) keepOpen(clear);
	}, [frame, keepOpen, mode.kind, openBox, regions, workspaceId]);
	/** Shrinks the open frame where `asked`, of the docked layout, lies mostly under it. */
	const giveWayFor = useMemoizedFn((asked: Element | null): void => {
		const root = rootReference.current;
		if (frame === null || root === null || asked === null) return;
		if (frame.getMode().kind !== 'open') return;
		if (isMostlyUnderWorkbenchFloatingFrame(root, asked)) frame.dispatch({ type: 'gave-way' });
	});
	const giveWayForPress = useMemoizedFn((target: EventTarget | null): void => {
		const root = rootReference.current;
		if (frame === null || root === null) return;
		if (!(target instanceof Element) || !root.contains(target)) return;
		if (pressesWorkbenchPageStillUnderFrame(root, target)) frame.dispatch({ type: 'gave-way' });
		else giveWayFor(resolveWorkbenchDockedAsk(target, true));
	});
	const giveWayForKeys = useMemoizedFn((target: EventTarget | null): void => {
		const root = rootReference.current;
		if (root === null || !(target instanceof Element) || !root.contains(target)) return;
		giveWayFor(resolveWorkbenchDockedAsk(target, false));
	});
	const giveWayForArea = useMemoizedFn((askedWorkspaceId: string, terminalContextId: string) => {
		const root = rootReference.current;
		if (root === null || askedWorkspaceId !== workspaceId) return;
		giveWayFor(findWorkbenchDockedAsk(root, terminalContextId));
	});
	React.useEffect(() => {
		const ownerDocument = rootReference.current?.ownerDocument;
		const view = ownerDocument?.defaultView ?? null;
		if (ownerDocument === undefined || view === null) return undefined;
		const press = (event: PointerEvent): void => giveWayForPress(event.target);
		ownerDocument.addEventListener('pointerdown', press, true);
		// Keys a closing menu or dialog gives back are not the person going there: where a choice of
		// that menu brought the frame up, as Move to Floating Window does, the frame stays.
		const stopFocus = listenForWorkbenchFocus(ownerDocument, (event, givenBack) => {
			if (!givenBack) giveWayForKeys(event.target);
		});
		let pending = 0;
		const stopAsks = windows.subscribeDockedAsks((askedWorkspaceId, terminalContextId) => {
			view.cancelAnimationFrame(pending);
			// The Workspace, the Tab and the Panel a request names are drawn by the next frame.
			pending = view.requestAnimationFrame(() => {
				giveWayForArea(askedWorkspaceId, terminalContextId);
			});
		});
		return () => {
			ownerDocument.removeEventListener('pointerdown', press, true);
			stopFocus();
			stopAsks();
			view.cancelAnimationFrame(pending);
		};
	}, [giveWayForArea, giveWayForKeys, giveWayForPress, rootReference, windows]);
	const covers = useMemoizedFn((target: EventTarget | null): boolean => {
		const root = rootReference.current;
		if (frame?.getMode().kind !== 'open' || root === null) return false;
		if (!(target instanceof Element) || target.closest(IN_FRONT) !== null) return false;
		if (resolveWorkbenchFocusRegionFromTarget(target) === null) return false;
		return isMostlyUnderWorkbenchFloatingFrame(root, target.closest(PANEL) ?? target);
	});
	return {
		covers,
		layout: {
			inactive: mode.kind === 'open' && keysBeside,
			keepOpen,
			movePip,
			openBox,
			pipGlideFrom,
			pipPosition,
			pipSize,
			regions,
			resizePip,
			underFileBar: fileBarOverContent,
		},
		stepAside,
		terminalAreaReference: setTerminalArea,
	};
}
