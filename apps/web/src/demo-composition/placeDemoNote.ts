import type { DemoTarget } from '../workbench-client';
import type { DemoRect } from './demo-targets';

type DemoNoteSide = 'above' | 'below' | 'inside-bottom' | 'inside-top' | 'left' | 'right';

/** The space between a note and what it points at, and between a note and the stage's edge. */
const GAP = 12;
/** Inside a Panel, a note stays below the Panel's own header. */
const PANEL_HEADER = 40;

/** Beside a row a note reads alongside it; over a large area it sits inside, clear of the prompt. */
const SIDES: Readonly<Record<DemoTarget['kind'] | 'key', readonly DemoNoteSide[]>> = {
	'child-item': ['above', 'left'],
	'child-strip': ['above', 'inside-top'],
	diff: ['inside-bottom'],
	'file-bar-content': ['left', 'inside-top'],
	'file-bar-toggle': ['below', 'left'],
	'file-bar-view': ['below', 'left'],
	'file-overlay-close': ['left', 'below'],
	interface: ['inside-bottom'],
	key: ['inside-bottom'],
	panel: ['inside-top'],
	panels: ['inside-top'],
	'scm-file': ['left', 'below'],
	'sidebar-agent': ['right', 'below'],
	'sidebar-agent-fold': ['right', 'below'],
	'sidebar-agents': ['right', 'inside-top'],
	'sidebar-toggle': ['below', 'right'],
	'sidebar-workspace': ['right', 'below'],
	tab: ['below', 'right'],
	window: ['inside-bottom'],
};

interface DemoNotePlacementInput {
	/** Where the note may go: the stage, in the page's viewport coordinates. */
	readonly bounds: DemoRect;
	readonly kind: DemoTarget['kind'] | 'key';
	readonly size: { readonly height: number; readonly width: number };
	readonly target: DemoRect;
}

function position(
	side: DemoNoteSide,
	{ kind, size, target }: DemoNotePlacementInput,
): { readonly x: number; readonly y: number } {
	const centerX = (target.left + target.right) / 2 - size.width / 2;
	const centerY = (target.top + target.bottom) / 2 - size.height / 2;
	switch (side) {
		case 'above':
			return { x: centerX, y: target.top - GAP - size.height };
		case 'below':
			return { x: target.right - size.width, y: target.bottom + GAP };
		case 'left':
			return { x: target.left - GAP - size.width, y: centerY };
		case 'right':
			return { x: target.right + GAP, y: centerY };
		case 'inside-bottom':
			return { x: centerX, y: target.bottom - GAP * 2 - size.height };
		case 'inside-top':
			return kind === 'panel'
				? { x: target.right - GAP - size.width, y: target.top + PANEL_HEADER }
				: { x: centerX, y: target.top + GAP * 2 };
	}
}

function fits(
	{ x, y }: { readonly x: number; readonly y: number },
	{ bounds, size }: DemoNotePlacementInput,
): boolean {
	return (
		x >= bounds.left + GAP &&
		y >= bounds.top + GAP &&
		x + size.width <= bounds.right - GAP &&
		y + size.height <= bounds.bottom - GAP
	);
}

/**
 * Where a note of `size` goes for its target, in the page's viewport coordinates: on the first of
 * the target's sides where it fits whole, else on its preferred side, kept within the stage.
 */
export function placeDemoNote(input: DemoNotePlacementInput): {
	readonly x: number;
	readonly y: number;
} {
	const sides = SIDES[input.kind];
	const placed = sides.map((side) => position(side, input)).find((each) => fits(each, input));
	const chosen = placed ?? position(sides[0] ?? 'inside-top', input);
	const { bounds, size } = input;
	return {
		x: Math.min(Math.max(chosen.x, bounds.left + GAP), bounds.right - GAP - size.width),
		y: Math.min(Math.max(chosen.y, bounds.top + GAP), bounds.bottom - GAP - size.height),
	};
}
