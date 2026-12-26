/**
 * A drawn shape: four cells of a square, each a quarter disc turned one of four ways, a full cell, or
 * nothing, in one or two tones. Its code names the cells from the top left clockwise, `0` to `3` for
 * a quarter disc by the corner its center stands on, `f` for full and `e` for empty, then each cell's
 * tone, `1` or `2`. A code says the whole shape, so a kept one draws the same wherever it is read.
 */
const SHAPE_CODE = /^[0-3ef]{4}[12]{4}$/u;

type Cell = '0' | '1' | '2' | '3' | 'e' | 'f';

const CELLS: readonly Cell[] = ['0', '1', '2', '3', 'f', 'e'];

/** Where each cell starts in the icon's sixteen units: top left, top right, bottom right, bottom left. */
const ORIGINS = [
	[2, 2],
	[8, 2],
	[8, 8],
	[2, 8],
] as const;
const SIZE = 6;

/** A cell a quarter turn clockwise on, with the whole square. */
function turned(cell: Cell, quarters: number): Cell {
	if (cell === 'e' || cell === 'f') return cell;
	return CELLS[(Number(cell) + quarters) % 4] ?? cell;
}

function mirrored(cell: Cell, order: readonly Cell[]): Cell {
	if (cell === 'e' || cell === 'f') return cell;
	return order[Number(cell)] ?? cell;
}

const LEFT_TO_RIGHT: readonly Cell[] = ['1', '0', '3', '2'];
const TOP_TO_BOTTOM: readonly Cell[] = ['3', '2', '1', '0'];

function cellPath(cell: string, [x, y]: readonly [number, number]): string {
	if (cell === 'f') return `M${x} ${y}h${SIZE}v${SIZE}h${-SIZE}z`;
	const corners = [
		[x, y],
		[x + SIZE, y],
		[x + SIZE, y + SIZE],
		[x, y + SIZE],
	] as const;
	const corner = Number(cell);
	const center = corners[corner];
	const from = corners[(corner + 1) % 4];
	const to = corners[(corner + 3) % 4];
	if (center === undefined || from === undefined || to === undefined) return '';
	return `M${center[0]} ${center[1]}L${from[0]} ${from[1]}A${SIZE} ${SIZE} 0 0 1 ${to[0]} ${to[1]}z`;
}

/** The two tones of a shape as paths in the icon's sixteen units; either may be empty. */
export interface NavigationIconShapePaths {
	readonly soft: string;
	readonly strong: string;
}

/** Draws a shape's code. A text that is no code draws nothing, as a code from a newer Client may be. */
export function navigationIconShapePaths(code: string): NavigationIconShapePaths | null {
	if (!SHAPE_CODE.test(code)) return null;
	let strong = '';
	let soft = '';
	ORIGINS.forEach((origin, index) => {
		const cell = code[index];
		if (cell === undefined || cell === 'e') return;
		if (code[index + 4] === '2') soft += cellPath(cell, origin);
		else strong += cellPath(cell, origin);
	});
	return { soft, strong };
}

function shapeCodes(): readonly string[] {
	const codes = new Set<string>();
	const admit = (cells: readonly Cell[], softCells: readonly number[] | null) => {
		const filled = cells.map((cell) => cell !== 'e');
		const full = cells.filter((cell) => cell === 'f').length;
		// A shape reaches across the square: one diagonal at least is filled, so no half stays empty.
		const across =
			(filled[0] === true && filled[2] === true) || (filled[1] === true && filled[3] === true);
		if (!across || full > 2 || (full === 2 && filled.filter(Boolean).length === 2)) return;
		const tones = cells.map((_, index) => (softCells?.includes(index) === true ? '2' : '1'));
		// A second tone that falls on nothing, or on everything, is the first tone again.
		const softened = cells.filter((cell, index) => cell !== 'e' && tones[index] === '2').length;
		if (softCells !== null && (softened === 0 || softened === filled.filter(Boolean).length))
			return;
		codes.add(cells.join('') + tones.join(''));
	};
	for (const first of CELLS) {
		const quarterTurns: readonly Cell[] = [
			first,
			turned(first, 1),
			turned(first, 2),
			turned(first, 3),
		];
		admit(quarterTurns, null);
		admit(quarterTurns, [1, 3]);
		for (const second of CELLS) {
			const halfTurn: readonly Cell[] = [first, second, turned(first, 2), turned(second, 2)];
			admit(halfTurn, null);
			admit(halfTurn, [1, 3]);
			const leftToRight: readonly Cell[] = [
				first,
				mirrored(first, LEFT_TO_RIGHT),
				mirrored(second, LEFT_TO_RIGHT),
				second,
			];
			admit(leftToRight, null);
			admit(leftToRight, [2, 3]);
			const topToBottom: readonly Cell[] = [
				first,
				second,
				mirrored(second, TOP_TO_BOTTOM),
				mirrored(first, TOP_TO_BOTTOM),
			];
			admit(topToBottom, null);
			admit(topToBottom, [1, 2]);
		}
	}
	return [...codes];
}

/** The codes in turn from each family that begins with the same cell, so that a figure is followed by another and not by itself turned. */
function inTurn(codes: readonly string[]): readonly string[] {
	const families = CELLS.map((first) => codes.filter((code) => code.startsWith(first)));
	const longest = Math.max(...families.map((family) => family.length));
	const ordered: string[] = [];
	for (let index = 0; index < longest; index += 1) {
		for (const family of families) {
			const code = family[index];
			if (code !== undefined) ordered.push(code);
		}
	}
	return ordered;
}

function offeredShapes(): readonly string[] {
	const codes = shapeCodes();
	const blocky = (code: string): boolean => code.slice(0, 4).includes('f');
	const twoTone = (code: string): boolean => code.slice(4).includes('2');
	const curved = codes.filter((code) => !blocky(code));
	return [
		...inTurn(curved.filter((code) => !twoTone(code))),
		...inTurn(curved.filter(twoTone)),
		...codes.filter(blocky),
	];
}

/**
 * Every shape a person can be offered: each has a turn or a mirror symmetry, which is what makes any
 * of them look drawn on purpose. They stand in the order of the chooser: the shapes of curves alone
 * in one tone, the same in two tones, then the shapes with a full cell.
 */
export const NAVIGATION_ICON_SHAPES: readonly string[] = offeredShapes();
