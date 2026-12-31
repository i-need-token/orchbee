import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { resolveWorkbenchAreaFocusTarget } from '../model/resolveWorkbenchAreaFocusTarget';
import {
	resolveWorkbenchFocusTarget,
	type WorkbenchFocusIntent,
	type WorkbenchFocusRegion,
	type WorkbenchFocusResolution,
} from '../model/resolveWorkbenchFocusTarget';
import type {
	WorkbenchContentFocusTarget,
	WorkbenchFocusAreas,
	WorkbenchFocusInvocation,
	WorkbenchFocusRouting,
	WorkbenchSuppliedFocusRegion,
	WorkbenchTerminalHandover,
} from '../types/workbench-focus-routing';
import {
	hasWorkbenchCommandSurface,
	hasWorkbenchExclusiveFocusSurface,
	isWorkbenchControlRowTarget,
	isWorkbenchExclusiveFocusTarget,
	orderWorkbenchLayoutStops,
	resolveWorkbenchDockedAreaFromTarget,
	resolveWorkbenchFloatingAreaFromTarget,
	resolveWorkbenchFocusOwnerFromTarget,
	resolveWorkbenchFocusRegionFromTarget,
} from '../utils/workbench-focus-dom';

/** `elsewhere` is an element no region holds, such as a column's toggle: the terminal leaves it focus. */
type WorkbenchFocusOwner = WorkbenchFocusRegion | 'elsewhere' | 'exclusive' | null;

/**
 * Whether the owner lets the terminal take focus by itself: `uncovered` while focus is nowhere,
 * which the terminal takes unless something covers it.
 */
type WorkbenchOwnerTerminalAutoFocus = 'allowed' | 'uncovered' | 'withheld';

function ownerTerminalAutoFocus(owner: WorkbenchFocusOwner): WorkbenchOwnerTerminalAutoFocus {
	if (owner === 'terminal') return 'allowed';
	return owner === null ? 'uncovered' : 'withheld';
}

/** Whether a change to the document brought or took away an element. */
function changesElements({ addedNodes, removedNodes }: MutationRecord): boolean {
	return [...addedNodes, ...removedNodes].some((node) => node.nodeType === Node.ELEMENT_NODE);
}

export function useWorkbenchFocusRouting({
	areas,
	contentTarget,
	isSidebarVisible,
	isTabStripVisible = true,
	resolveTerminalTarget,
}: {
	/**
	 * Where a Session lays out Areas of Tabs, the Areas the region cycle visits one at a time in their
	 * place in the order; absent, the cycle goes through the ordinary regions only.
	 */
	readonly areas?: WorkbenchFocusAreas | undefined;
	/**
	 * Where Panels show files and web pages, the one that takes the keys given back to the terminal
	 * area in place of a terminal, as VS Code gives them back to the active editor; absent where none
	 * can.
	 */
	readonly contentTarget?: WorkbenchContentFocusTarget | undefined;
	readonly isSidebarVisible: boolean;
	/** False while the mobile layout's Tab list, which holds its strip, is closed. */
	readonly isTabStripVisible?: boolean | undefined;
	readonly resolveTerminalTarget: () => string | null;
}): WorkbenchFocusRouting {
	// Only whether the owner lets the terminal take focus by itself reaches the render; focus moving
	// between the sidebar, the Tab Strip and other places that withhold it renders nothing.
	const ownerReference = React.useRef<WorkbenchFocusOwner>(
		resolveTerminalTarget() === null && (contentTarget?.resolve() ?? null) === null
			? null
			: 'terminal',
	);
	const [ownerAutoFocus, setOwnerAutoFocus] =
		React.useState<WorkbenchOwnerTerminalAutoFocus>('allowed');
	/** What covers the terminal and takes the keyboard given back; null while nothing does. */
	const coverReference = React.useRef<{ readonly takeKeys: () => boolean } | null>(null);
	const [terminalCovered, setTerminalCovered] = React.useState(false);
	const [sidebarFocusRequest, setSidebarFocusRequest] = React.useState(0);
	const [tabStripFocus, setTabStripFocus] = React.useState<{
		readonly area: string | null;
		readonly request: number;
	}>({ area: null, request: 0 });
	const [exclusiveSurfaceMounted, setExclusiveSurfaceMounted] = React.useState(false);
	const terminalFocusSequenceReference = React.useRef(0);
	const [terminalFocusRequest, setTerminalFocusRequest] =
		React.useState<WorkbenchFocusRouting['terminalFocusRequest']>(null);
	const interactionSequenceReference = React.useRef(0);
	/** The focus move made once a closing menu or dialog has given focus back. */
	const pendingFocusReference = React.useRef<(() => void) | null>(null);
	/** What was chosen in a menu that is still to close, in the order it was chosen. */
	const chosenReference = React.useRef<(() => void)[]>([]);
	/**
	 * What of the terminal area or the floating window had the keys as a Tab row or the rail was pressed,
	 * until the next press or key but an Escape, with what covered the terminal then, and whether a menu
	 * or dialog has closed since. A web page has them without an element of the document.
	 */
	const heldThroughRowReference = React.useRef<{
		readonly cover: { readonly takeKeys: () => boolean } | null;
		readonly due: boolean;
		readonly holder: HTMLElement | 'page';
	} | null>(null);
	/** The region of the last focus outside any menu or dialog, where a closing one returns it. */
	const focusReturnRegionReference = React.useRef<WorkbenchFocusRegion | null>(null);
	/** Whether that last focus outside any menu or dialog was in the floating window's Area. */
	const focusReturnFloatingReference = React.useRef(false);
	/** The docked Area that last focus outside any menu or dialog was in; null outside one. */
	const focusReturnDockedReference = React.useRef<string | null>(null);
	/** How each region that shows only at times takes the keys, while it shows. */
	const [suppliedRegions] = React.useState(
		() => new Map<WorkbenchSuppliedFocusRegion, () => void>(),
	);

	const updateOwner = useMemoizedFn((nextOwner: WorkbenchFocusOwner): void => {
		ownerReference.current = nextOwner;
		setOwnerAutoFocus(ownerTerminalAutoFocus(nextOwner));
	});
	// The terminal area takes the keys where its focused Panel shows a terminal, a file or a page.
	const terminalAreaTakesKeys = useMemoizedFn(
		(): boolean => resolveTerminalTarget() !== null || (contentTarget?.resolve() ?? null) !== null,
	);
	const availableRegions = useMemoizedFn((): readonly WorkbenchFocusRegion[] => [
		...(terminalAreaTakesKeys() ? (['terminal'] as const) : []),
		...(isTabStripVisible ? (['tab-strip'] as const) : []),
		...(isSidebarVisible ? (['sidebar'] as const) : []),
		...suppliedRegions.keys(),
	]);
	const requestTerminalFocus = useMemoizedFn((): boolean => {
		if (typeof document !== 'undefined') {
			if (hasWorkbenchExclusiveFocusSurface(document)) return false;
			setExclusiveSurfaceMounted(false);
		}
		const presentationId = resolveTerminalTarget();
		if (presentationId === null) {
			const contentId = contentTarget?.resolve() ?? null;
			if (contentTarget === undefined || contentId === null) return false;
			updateOwner('terminal');
			contentTarget.focus(contentId);
			return true;
		}
		terminalFocusSequenceReference.current += 1;
		updateOwner('terminal');
		contentTarget?.release();
		setTerminalFocusRequest({
			presentationId,
			sequence: terminalFocusSequenceReference.current,
		});
		return true;
	});
	const coverTerminal = useMemoizedFn((takeKeys: () => boolean): (() => void) => {
		const cover = { takeKeys };
		coverReference.current = cover;
		setTerminalCovered(true);
		return () => {
			if (coverReference.current !== cover) return;
			coverReference.current = null;
			setTerminalCovered(false);
		};
	});
	const returnKeyboard = useMemoizedFn((): boolean => {
		if (typeof document !== 'undefined' && hasWorkbenchExclusiveFocusSurface(document)) {
			return false;
		}
		return coverReference.current?.takeKeys() === true || requestTerminalFocus();
	});
	const beginTerminalHandover = useMemoizedFn((): WorkbenchTerminalHandover => {
		const claimedInteraction = interactionSequenceReference.current;
		const shownTerminal = resolveTerminalTarget();
		const areaLeft = areas?.watchFocused();
		const held = (): boolean => interactionSequenceReference.current === claimedInteraction;
		const handOver = (): void => {
			if (areaLeft?.() === true) {
				// Once React has taken the Area away, it is known what then covers the terminal.
				requestAnimationFrame(() => {
					if (held()) returnKeyboard();
				});
			} else if (resolveTerminalTarget() === shownTerminal) returnKeyboard();
			else requestTerminalFocus();
		};
		return {
			complete: (focus) => {
				if (!held()) return;
				const give = focus ?? handOver;
				// A closing menu or dialog still gives focus back, so the keyboard moves after that.
				if (typeof document !== 'undefined' && hasWorkbenchExclusiveFocusSurface(document)) {
					pendingFocusReference.current = give;
					return;
				}
				give();
			},
			held,
		};
	});
	const afterMenu = useMemoizedFn((act: () => void): void => {
		if (exclusiveSurfaceMounted) chosenReference.current.push(act);
		else act();
	});
	/** Whether a row of the open command surface asks, so the move waits for it to close. */
	const asksFromOpenCommandSurface = (invocation: WorkbenchFocusInvocation | undefined) =>
		invocation?.fromCommandSurface === true &&
		typeof document !== 'undefined' &&
		hasWorkbenchCommandSurface(document);
	const getResolution = useMemoizedFn(
		(
			intent: WorkbenchFocusIntent,
			invocation?: WorkbenchFocusInvocation,
		): WorkbenchFocusResolution => {
			const activeElement = typeof document === 'undefined' ? null : document.activeElement;
			const fromCommandSurface = asksFromOpenCommandSurface(invocation);
			const exclusiveSurfaceActive =
				typeof document === 'undefined'
					? exclusiveSurfaceMounted
					: hasWorkbenchExclusiveFocusSurface(document, fromCommandSurface) ||
						isWorkbenchExclusiveFocusTarget(activeElement, fromCommandSurface);
			const currentRegion = fromCommandSurface
				? focusReturnRegionReference.current
				: resolveWorkbenchFocusRegionFromTarget(activeElement);
			if (areas !== undefined && intent.kind === 'cycle') {
				const supplied = [...suppliedRegions.keys()];
				const floating = fromCommandSurface
					? focusReturnFloatingReference.current
					: resolveWorkbenchFloatingAreaFromTarget(activeElement) !== null;
				return resolveWorkbenchAreaFocusTarget({
					current: {
						docked: fromCommandSurface
							? focusReturnDockedReference.current
							: resolveWorkbenchDockedAreaFromTarget(activeElement),
						region: floating ? 'file-overlay' : currentRegion,
					},
					direction: intent.direction,
					exclusiveSurfaceActive,
					layout: orderWorkbenchLayoutStops(
						typeof document === 'undefined' ? null : document,
						areas.layout(),
						supplied.includes('file-bar'),
					),
					overlay: supplied.includes('file-overlay'),
					sidebar: isSidebarVisible,
				});
			}
			return resolveWorkbenchFocusTarget({
				availableRegions: availableRegions(),
				currentRegion,
				exclusiveSurfaceActive,
				intent,
			});
		},
	);
	const focusRegion = useMemoizedFn((region: WorkbenchFocusRegion): void => {
		if (!availableRegions().includes(region)) return;
		updateOwner(region);
		switch (region) {
			case 'sidebar':
				setSidebarFocusRequest((current) => current + 1);
				break;
			case 'tab-strip': {
				const area = areas?.focused() ?? null;
				setTabStripFocus((current) => ({ area, request: current.request + 1 }));
				break;
			}
			case 'terminal':
				requestTerminalFocus();
				break;
			case 'file-bar':
			case 'file-overlay':
				suppliedRegions.get(region)?.();
				break;
		}
	});
	/** Takes the target a resolution names: an Area of Tabs as a whole where the cycle visits Areas. */
	const focusTarget = (
		intent: WorkbenchFocusIntent,
		target: Extract<WorkbenchFocusResolution, { readonly kind: 'target' }>,
	): void => {
		if (areas === undefined || intent.kind !== 'cycle' || target.region !== 'terminal') {
			focusRegion(target.region);
			return;
		}
		updateOwner('terminal');
		if (target.area !== undefined) areas.enter(target.area);
		requestTerminalFocus();
	};
	const supplyRegion = useMemoizedFn(
		(region: WorkbenchSuppliedFocusRegion, focus: () => void): (() => void) => {
			suppliedRegions.set(region, focus);
			return () => {
				if (suppliedRegions.get(region) === focus) suppliedRegions.delete(region);
			};
		},
	);
	const focus = useMemoizedFn(
		(
			intent: WorkbenchFocusIntent,
			invocation?: WorkbenchFocusInvocation,
		): WorkbenchFocusResolution => {
			const resolution = getResolution(intent, invocation);
			if (resolution.kind !== 'target') return resolution;
			// The closing command surface still gives focus back, so the target takes it after that.
			if (asksFromOpenCommandSurface(invocation)) {
				pendingFocusReference.current = () => focusTarget(intent, resolution);
				return resolution;
			}
			focusTarget(intent, resolution);
			return resolution;
		},
	);
	const onFocusCapture = useMemoizedFn((event: React.FocusEvent<HTMLDivElement>): void => {
		if (isWorkbenchExclusiveFocusTarget(event.target)) {
			updateOwner('exclusive');
			return;
		}
		if (hasWorkbenchExclusiveFocusSurface(event.currentTarget.ownerDocument)) {
			updateOwner('exclusive');
			return;
		}
		if (!event.currentTarget.contains(event.target)) return;
		focusReturnRegionReference.current = resolveWorkbenchFocusRegionFromTarget(event.target);
		focusReturnFloatingReference.current =
			resolveWorkbenchFloatingAreaFromTarget(event.target) !== null;
		focusReturnDockedReference.current = resolveWorkbenchDockedAreaFromTarget(event.target);
		updateOwner(resolveWorkbenchFocusOwnerFromTarget(event.target));
		returnThroughRow(event.target);
	});
	const onBlurCapture = useMemoizedFn((event: React.FocusEvent<HTMLDivElement>): void => {
		if (isWorkbenchExclusiveFocusTarget(event.relatedTarget)) {
			updateOwner('exclusive');
			return;
		}
		if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
			return;
		}
		if (hasWorkbenchExclusiveFocusSurface(event.currentTarget.ownerDocument)) {
			updateOwner('exclusive');
			return;
		}
		updateOwner(resolveWorkbenchFocusOwnerFromTarget(event.relatedTarget));
	});
	React.useEffect(() => {
		if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
			return undefined;
		}
		const reconcileExclusiveSurface = (): void => {
			setExclusiveSurfaceMounted(hasWorkbenchExclusiveFocusSurface(document));
		};
		reconcileExclusiveSurface();
		const observer = new MutationObserver((changes) => {
			// Text alone brings or takes away no surface, and it comes with every letter typed or written.
			if (changes.some(changesElements)) reconcileExclusiveSurface();
		});
		observer.observe(document.body, { childList: true, subtree: true });
		return () => observer.disconnect();
	}, []);
	React.useEffect(() => {
		if (exclusiveSurfaceMounted) {
			updateOwner('exclusive');
			return;
		}
		if (ownerReference.current !== 'exclusive') return;
		updateOwner(
			typeof document === 'undefined'
				? null
				: resolveWorkbenchFocusOwnerFromTarget(document.activeElement),
		);
	}, [exclusiveSurfaceMounted, updateOwner]);
	// A menu that a press in a Tab row or on the rail opened leaves the keys where they were before the
	// press: closed, it gives them to what was pressed, before or after it is gone, where nothing typed
	// next would show.
	// Each menu within it that closes along gives them there once more. What a choice opened over it by
	// then takes them instead.
	const returnThroughRow = useMemoizedFn((focused: Element | null): void => {
		const held = heldThroughRowReference.current;
		if (held?.due !== true || !isWorkbenchControlRowTarget(focused)) return;
		if (held.holder !== 'page' && !held.holder.isConnected) return;
		const cover = coverReference.current;
		if (cover !== null && cover !== held.cover && cover.takeKeys()) return;
		if (held.holder === 'page') returnKeyboard();
		else held.holder.focus({ preventScroll: true });
	});
	/** What of the terminal area or the floating window has the keys now; null while neither has. */
	const contentHolder = useMemoizedFn((): HTMLElement | 'page' | null => {
		const { activeElement, body } = document;
		if (activeElement === null || activeElement === body) {
			return resolveTerminalTarget() === null && (contentTarget?.resolve() ?? null) !== null
				? 'page'
				: null;
		}
		const region = resolveWorkbenchFocusRegionFromTarget(activeElement);
		return activeElement instanceof HTMLElement &&
			(region === 'terminal' || region === 'file-overlay')
			? activeElement
			: null;
	});
	React.useEffect(() => {
		if (exclusiveSurfaceMounted) return;
		const pending = pendingFocusReference.current;
		pendingFocusReference.current = null;
		if (pending !== null) {
			heldThroughRowReference.current = null;
			pending();
			return;
		}
		const held = heldThroughRowReference.current;
		if (held === null) return;
		heldThroughRowReference.current = { ...held, due: true };
		returnThroughRow(document.activeElement);
	}, [exclusiveSurfaceMounted, returnThroughRow]);
	React.useEffect(() => {
		if (exclusiveSurfaceMounted || chosenReference.current.length === 0) return;
		// The menu gives the keys back in a microtask it queued as it left, before this Effect.
		queueMicrotask(() => {
			// They are back where they were, and from here on they are the choice's to move.
			heldThroughRowReference.current = null;
			for (const act of chosenReference.current.splice(0)) act();
		});
	}, [exclusiveSurfaceMounted]);
	React.useEffect(() => {
		const countInteraction = (event: Event): void => {
			interactionSequenceReference.current += 1;
			pendingFocusReference.current = null;
			// A key only ends what a press in a Tab row or on the rail left to give back.
			if (event.type === 'keydown' && heldThroughRowReference.current === null) return;
			// What is pressed or typed in a menu or dialog belongs to the press that opened it, as does an
			// Escape more than its menus took, pressed before the last of them has given the keys back.
			if (hasWorkbenchExclusiveFocusSurface(document)) return;
			if (event instanceof KeyboardEvent && event.key === 'Escape') return;
			const holder =
				event.type === 'pointerdown' && isWorkbenchControlRowTarget(event.target)
					? contentHolder()
					: null;
			heldThroughRowReference.current =
				holder === null ? null : { cover: coverReference.current, due: false, holder };
		};
		// Ahead of every document-level shortcut, so a press never revokes the request it starts.
		window.addEventListener('keydown', countInteraction, true);
		window.addEventListener('pointerdown', countInteraction, true);
		return () => {
			window.removeEventListener('keydown', countInteraction, true);
			window.removeEventListener('pointerdown', countInteraction, true);
		};
	}, [contentHolder]);

	return {
		afterMenu,
		beginTerminalHandover,
		coverTerminal,
		focus,
		getResolution,
		onBlurCapture,
		onFocusCapture,
		returnKeyboard,
		sidebarFocusRequest,
		supplyRegion,
		tabStripFocusArea: tabStripFocus.area,
		tabStripFocusRequest: tabStripFocus.request,
		terminalAutoFocusAllowed:
			!exclusiveSurfaceMounted &&
			(ownerAutoFocus === 'allowed' || (ownerAutoFocus === 'uncovered' && !terminalCovered)),
		terminalFocusRequest,
		requestTerminalFocus,
	};
}
