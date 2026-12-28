import type { DetailedFontMetrics } from './font-metrics';
import {
	GHOSTTY_SPRITE_RANGES,
	GHOSTTY_SPRITE_RASTERS,
	type GeneratedGhosttySpriteRaster,
} from './ghostty-sprite-raster.generated';

type LineStyle = 'none' | 'light' | 'heavy' | 'double';

interface BoxLines {
	readonly up: LineStyle;
	readonly right: LineStyle;
	readonly down: LineStyle;
	readonly left: LineStyle;
}

interface SpriteGeometry {
	readonly width: number;
	readonly height: number;
	readonly boxThickness: number;
}

interface SpriteRasterPadding {
	readonly x: number;
	readonly y: number;
}

interface DecodedSpriteRaster {
	readonly glyphs: Array<Uint8Array | undefined>;
	readonly offsets: DataView;
	readonly runs: Uint8Array;
}

const LINE_STYLES = new Map<string, LineStyle>([
	['l', 'light'],
	['h', 'heavy'],
	['d', 'double'],
]);
/**
 * Every box character made of solid lines, by its first codepoint: the lines from its middle up,
 * right, down and left, each light, heavy, double or absent (-). The dashed characters between the
 * runs and the arcs and diagonals after them have shapes of their own.
 */
const BOX_LINES = new Map<number, BoxLines>(
	(
		[
			[0x2500, '-l-l -h-h l-l- h-h-'],
			[0x250c, '-ll- -hl- -lh- -hh- --ll --lh --hl --hh ll-- lh-- hl-- hh-- l--l l--h h--l h--h'],
			[0x251c, 'lll- lhl- hll- llh- hlh- hhl- lhh- hhh- l-ll l-lh h-ll l-hl h-hl h-lh l-hh h-hh'],
			[0x252c, '-lll -llh -hll -hlh -lhl -lhh -hhl -hhh ll-l ll-h lh-l lh-h hl-l hl-h hh-l hh-h'],
			[0x253c, 'llll lllh lhll lhlh hlll llhl hlhl hllh hhll llhh lhhl hhlh lhhh hlhh hhhl hhhh'],
			[0x2550, '-d-d d-d- -dl- -ld- -dd- --ld --dl --dd ld-- dl-- dd-- l--d d--l d--d'],
			[0x255e, 'ldl- dld- ddd- l-ld d-dl d-dd -dld -ldl -ddd ld-d dl-l dd-d ldld dldl dddd'],
			[0x2574, '---l l--- -l-- --l- ---h h--- -h-- --h- -h-l l-h- -l-h h-l-'],
		] as const
	).flatMap(([first, characters]) =>
		characters.split(' ').map((arms, index): [number, BoxLines] => {
			const styles = Array.from(arms, (arm) => LINE_STYLES.get(arm));
			const [up = 'none', right = 'none', down = 'none', left = 'none'] = styles;
			return [first + index, { up, right, down, left }];
		}),
	),
);

const POWERLINE_CODEPOINTS = new Set([0xe0b0, 0xe0b1, 0xe0b2, 0xe0b3]);
const ROUNDED_CORNER_START = 0x256d;
const ROUNDED_CORNER_END = 0x2570;
const CORNER_TRIANGLE_START = 0x25e2;
const CORNER_TRIANGLE_END = 0x25e5;
const BLOCK_ELEMENT_START = 0x2580;
const BLOCK_ELEMENT_END = 0x259f;
const decodedSpriteRasters: Array<DecodedSpriteRaster | undefined> = Array.from({
	length: GHOSTTY_SPRITE_RASTERS.length,
});

/** Return whether the pinned Ghostty sprite face owns this codepoint. */
export function isGhosttySprite(codepoint: number): boolean {
	return ghosttySpriteIndex(codepoint) !== null;
}

/** Draw a supported Ghostty sprite using the renderer's cell metrics. */
export function drawGhosttySprite(
	context: CanvasRenderingContext2D,
	codepoint: number,
	x: number,
	y: number,
	width: number,
	height: number,
	boxThickness: number,
): boolean {
	const geometry = {
		width: Math.max(1, Math.round(width)),
		height: Math.max(1, Math.round(height)),
		boxThickness: Math.max(1, Math.round(boxThickness)),
	} satisfies SpriteGeometry;
	const spriteIndex = ghosttySpriteIndex(codepoint);
	if (spriteIndex === null) return false;
	if (isReferenceSpriteGeometry(geometry)) {
		drawGeneratedSprite(context, spriteIndex, x, y, geometry);
		return true;
	}
	const lines = BOX_LINES.get(codepoint);
	if (lines) {
		drawBoxLines(context, x, y, geometry, lines);
		return true;
	}
	if (POWERLINE_CODEPOINTS.has(codepoint)) {
		drawPowerline(context, codepoint, x, y, geometry);
		return true;
	}
	if (isBetween(codepoint, ROUNDED_CORNER_START, ROUNDED_CORNER_END)) {
		drawRoundedCorner(context, codepoint, x, y, geometry);
		return true;
	}
	if (isBetween(codepoint, BLOCK_ELEMENT_START, BLOCK_ELEMENT_END)) {
		drawBlockElement(context, codepoint, x, y, geometry);
		return true;
	}
	if (isBetween(codepoint, CORNER_TRIANGLE_START, CORNER_TRIANGLE_END)) {
		drawCornerTriangle(context, codepoint, x, y, geometry);
		return true;
	}
	drawGeneratedSprite(context, spriteIndex, x, y, geometry);
	return true;
}

function isReferenceSpriteGeometry(geometry: SpriteGeometry): boolean {
	return GHOSTTY_SPRITE_RASTERS.some(
		(raster) =>
			raster.width === geometry.width &&
			raster.height === geometry.height &&
			raster.boxThickness === geometry.boxThickness,
	);
}

function ghosttySpriteIndex(codepoint: number): number | null {
	if (!Number.isInteger(codepoint) || codepoint < 0) return null;
	let offset = 0;
	for (const [start, end] of GHOSTTY_SPRITE_RANGES) {
		if (codepoint < start) return null;
		if (codepoint <= end) return offset + codepoint - start;
		offset += end - start + 1;
	}
	return null;
}

function drawGeneratedSprite(
	context: CanvasRenderingContext2D,
	spriteIndex: number,
	x: number,
	y: number,
	geometry: SpriteGeometry,
): void {
	const rasterIndex = selectSpriteRaster(geometry);
	const source = GHOSTTY_SPRITE_RASTERS[rasterIndex];
	if (source === undefined) return;
	const decoded = decodeSpriteRaster(rasterIndex, source);
	const glyph = decodeSpriteGlyph(spriteIndex, source, decoded);
	const targetPadding = ghosttySpriteRasterPadding(geometry.width, geometry.height);
	const targetWidth = geometry.width + targetPadding.x * 2;
	const targetHeight = geometry.height + targetPadding.y * 2;
	const sourceAlpha = Number.isFinite(context.globalAlpha) ? context.globalAlpha : 1;
	context.save();
	for (let targetY = 0; targetY < targetHeight; targetY++) {
		const sourceY = Math.min(
			spriteRasterHeight(source) - 1,
			Math.floor(((targetY + 0.5) * spriteRasterHeight(source)) / targetHeight),
		);
		let targetX = 0;
		while (targetX < targetWidth) {
			const alpha = sampledAlpha(glyph, source, targetWidth, sourceY, targetX);
			if (alpha === 0) {
				targetX++;
				continue;
			}
			let runEnd = targetX + 1;
			while (
				runEnd < targetWidth &&
				sampledAlpha(glyph, source, targetWidth, sourceY, runEnd) === alpha
			) {
				runEnd++;
			}
			context.globalAlpha = sourceAlpha * (alpha / 255);
			context.fillRect(
				x - targetPadding.x + targetX,
				y - targetPadding.y + targetY,
				runEnd - targetX,
				1,
			);
			targetX = runEnd;
		}
	}
	context.restore();
}

function sampledAlpha(
	glyph: Uint8Array,
	source: GeneratedGhosttySpriteRaster,
	targetWidth: number,
	sourceY: number,
	targetX: number,
): number {
	const sourceX = Math.min(
		spriteRasterWidth(source) - 1,
		Math.floor(((targetX + 0.5) * spriteRasterWidth(source)) / targetWidth),
	);
	return glyph[sourceY * spriteRasterWidth(source) + sourceX] ?? 0;
}

function decodeSpriteGlyph(
	spriteIndex: number,
	raster: GeneratedGhosttySpriteRaster,
	decoded: DecodedSpriteRaster,
): Uint8Array {
	const cached = decoded.glyphs[spriteIndex];
	if (cached !== undefined) return cached;
	const rasterWidth = spriteRasterWidth(raster);
	const glyph = new Uint8Array(rasterWidth * spriteRasterHeight(raster));
	const runStart = decoded.offsets.getUint32(spriteIndex * 4, true);
	const runEnd = decoded.offsets.getUint32((spriteIndex + 1) * 4, true);
	for (let run = runStart; run < runEnd; run++) {
		const offset = run * 4;
		const x = decoded.runs[offset] ?? 0;
		const y = decoded.runs[offset + 1] ?? 0;
		const width = decoded.runs[offset + 2] ?? 0;
		const alpha = decoded.runs[offset + 3] ?? 0;
		glyph.fill(alpha, y * rasterWidth + x, y * rasterWidth + x + width);
	}
	decoded.glyphs[spriteIndex] = glyph;
	return glyph;
}

function spriteRasterWidth(raster: GeneratedGhosttySpriteRaster): number {
	return raster.width + raster.paddingX * 2;
}

function spriteRasterHeight(raster: GeneratedGhosttySpriteRaster): number {
	return raster.height + raster.paddingY * 2;
}

function selectSpriteRaster(geometry: SpriteGeometry): number {
	let selected = 0;
	let selectedScore = Number.POSITIVE_INFINITY;
	for (const [index, raster] of GHOSTTY_SPRITE_RASTERS.entries()) {
		const ratios = [
			geometry.width / raster.width,
			geometry.height / raster.height,
			geometry.boxThickness / raster.boxThickness,
		];
		const mean = ratios.reduce((total, ratio) => total + ratio, 0) / ratios.length;
		const score =
			ratios.reduce((total, ratio) => total + Math.abs(ratio - mean), 0) / mean +
			Math.abs(mean - 1) / 1_000;
		if (score >= selectedScore) continue;
		selected = index;
		selectedScore = score;
	}
	return selected;
}

function decodeSpriteRaster(
	index: number,
	raster: GeneratedGhosttySpriteRaster,
): DecodedSpriteRaster {
	const cached = decodedSpriteRasters[index];
	if (cached !== undefined) return cached;
	const offsetBytes = decodeBase64(raster.offsets);
	const decoded = {
		glyphs: [],
		offsets: new DataView(offsetBytes.buffer, offsetBytes.byteOffset, offsetBytes.byteLength),
		runs: decodeBase64(raster.runs),
	};
	decodedSpriteRasters[index] = decoded;
	return decoded;
}

function decodeBase64(chunks: readonly string[]): Uint8Array {
	const binary = atob(chunks.join(''));
	return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function drawRoundedCorner(
	context: CanvasRenderingContext2D,
	codepoint: number,
	x: number,
	y: number,
	geometry: SpriteGeometry,
): void {
	const { width, height, boxThickness } = geometry;
	const centerX = Math.floor(Math.max(0, width - boxThickness) / 2) + boxThickness / 2;
	const centerY = Math.floor(Math.max(0, height - boxThickness) / 2) + boxThickness / 2;
	const radius = Math.min(width, height) / 2;
	const controlDistance = radius / 4;

	context.save();
	context.beginPath();
	if (codepoint === 0x256d) {
		context.moveTo(x + centerX, y + height);
		context.lineTo(x + centerX, y + centerY + radius);
		context.bezierCurveTo(
			x + centerX,
			y + centerY + controlDistance,
			x + centerX + controlDistance,
			y + centerY,
			x + centerX + radius,
			y + centerY,
		);
		context.lineTo(x + width, y + centerY);
	} else if (codepoint === 0x256e) {
		context.moveTo(x + centerX, y + height);
		context.lineTo(x + centerX, y + centerY + radius);
		context.bezierCurveTo(
			x + centerX,
			y + centerY + controlDistance,
			x + centerX - controlDistance,
			y + centerY,
			x + centerX - radius,
			y + centerY,
		);
		context.lineTo(x, y + centerY);
	} else if (codepoint === 0x256f) {
		context.moveTo(x + centerX, y);
		context.lineTo(x + centerX, y + centerY - radius);
		context.bezierCurveTo(
			x + centerX,
			y + centerY - controlDistance,
			x + centerX - controlDistance,
			y + centerY,
			x + centerX - radius,
			y + centerY,
		);
		context.lineTo(x, y + centerY);
	} else {
		context.moveTo(x + centerX, y);
		context.lineTo(x + centerX, y + centerY - radius);
		context.bezierCurveTo(
			x + centerX,
			y + centerY - controlDistance,
			x + centerX + controlDistance,
			y + centerY,
			x + centerX + radius,
			y + centerY,
		);
		context.lineTo(x + width, y + centerY);
	}
	context.lineCap = 'butt';
	context.lineWidth = boxThickness;
	context.strokeStyle = context.fillStyle;
	context.stroke();
	context.restore();
}

/** Convert the CSS-pixel terminal metrics to one physical sprite cell. */
export function physicalSpriteGeometry(
	metrics: DetailedFontMetrics,
	devicePixelRatio: number,
	cellWidth: number,
): SpriteGeometry {
	return {
		width: Math.max(1, Math.round(metrics.cellWidth * cellWidth * devicePixelRatio)),
		height: Math.max(1, Math.round(metrics.cellHeight * devicePixelRatio)),
		boxThickness: Math.max(1, Math.round(metrics.boxThickness * devicePixelRatio)),
	};
}

/** Return the physical padding carried by Ghostty's sprite canvas around one cell. */
export function ghosttySpriteRasterPadding(width: number, height: number): SpriteRasterPadding {
	return {
		x: Math.floor(Math.max(1, Math.round(width)) / 4),
		y: Math.floor(Math.max(1, Math.round(height)) / 4),
	};
}

function drawBoxLines(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	geometry: SpriteGeometry,
	lines: BoxLines,
): void {
	const { width, height, boxThickness: light } = geometry;
	const heavy = light * 2;

	const horizontalLightTop = saturatingHalf(height, light);
	const horizontalLightBottom = horizontalLightTop + light;
	const horizontalHeavyTop = saturatingHalf(height, heavy);
	const horizontalHeavyBottom = horizontalHeavyTop + heavy;
	const horizontalDoubleTop = Math.max(0, horizontalLightTop - light);
	const horizontalDoubleBottom = horizontalLightBottom + light;

	const verticalLightLeft = saturatingHalf(width, light);
	const verticalLightRight = verticalLightLeft + light;
	const verticalHeavyLeft = saturatingHalf(width, heavy);
	const verticalHeavyRight = verticalHeavyLeft + heavy;
	const verticalDoubleLeft = Math.max(0, verticalLightLeft - light);
	const verticalDoubleRight = verticalLightRight + light;

	let upBottom: number;
	if (lines.left === 'heavy' || lines.right === 'heavy') {
		upBottom = horizontalHeavyBottom;
	} else if (lines.left !== lines.right || lines.down === lines.up) {
		upBottom =
			lines.left === 'double' || lines.right === 'double'
				? horizontalDoubleBottom
				: horizontalLightBottom;
	} else if (lines.left === 'none' && lines.right === 'none') {
		upBottom = horizontalLightBottom;
	} else {
		upBottom = horizontalLightTop;
	}

	let downTop: number;
	if (lines.left === 'heavy' || lines.right === 'heavy') {
		downTop = horizontalHeavyTop;
	} else if (lines.left !== lines.right || lines.up === lines.down) {
		downTop =
			lines.left === 'double' || lines.right === 'double'
				? horizontalDoubleTop
				: horizontalLightTop;
	} else if (lines.left === 'none' && lines.right === 'none') {
		downTop = horizontalLightTop;
	} else {
		downTop = horizontalLightBottom;
	}

	let leftRight: number;
	if (lines.up === 'heavy' || lines.down === 'heavy') {
		leftRight = verticalHeavyRight;
	} else if (lines.up !== lines.down || lines.left === lines.right) {
		leftRight =
			lines.up === 'double' || lines.down === 'double' ? verticalDoubleRight : verticalLightRight;
	} else if (lines.up === 'none' && lines.down === 'none') {
		leftRight = verticalLightRight;
	} else {
		leftRight = verticalLightLeft;
	}

	let rightLeft: number;
	if (lines.up === 'heavy' || lines.down === 'heavy') {
		rightLeft = verticalHeavyLeft;
	} else if (lines.up !== lines.down || lines.right === lines.left) {
		rightLeft =
			lines.up === 'double' || lines.down === 'double' ? verticalDoubleLeft : verticalLightLeft;
	} else if (lines.up === 'none' && lines.down === 'none') {
		rightLeft = verticalLightLeft;
	} else {
		rightLeft = verticalLightRight;
	}

	if (lines.up === 'light') {
		fillBox(context, x, y, verticalLightLeft, 0, verticalLightRight, upBottom);
	} else if (lines.up === 'heavy') {
		fillBox(context, x, y, verticalHeavyLeft, 0, verticalHeavyRight, upBottom);
	} else if (lines.up === 'double') {
		const leftBottom = lines.left === 'double' ? horizontalLightTop : upBottom;
		const rightBottom = lines.right === 'double' ? horizontalLightTop : upBottom;
		fillBox(context, x, y, verticalDoubleLeft, 0, verticalLightLeft, leftBottom);
		fillBox(context, x, y, verticalLightRight, 0, verticalDoubleRight, rightBottom);
	}

	if (lines.right === 'light') {
		fillBox(context, x, y, rightLeft, horizontalLightTop, width, horizontalLightBottom);
	} else if (lines.right === 'heavy') {
		fillBox(context, x, y, rightLeft, horizontalHeavyTop, width, horizontalHeavyBottom);
	} else if (lines.right === 'double') {
		const topLeft = lines.up === 'double' ? verticalLightRight : rightLeft;
		const bottomLeft = lines.down === 'double' ? verticalLightRight : rightLeft;
		fillBox(context, x, y, topLeft, horizontalDoubleTop, width, horizontalLightTop);
		fillBox(context, x, y, bottomLeft, horizontalLightBottom, width, horizontalDoubleBottom);
	}

	if (lines.down === 'light') {
		fillBox(context, x, y, verticalLightLeft, downTop, verticalLightRight, height);
	} else if (lines.down === 'heavy') {
		fillBox(context, x, y, verticalHeavyLeft, downTop, verticalHeavyRight, height);
	} else if (lines.down === 'double') {
		const leftTop = lines.left === 'double' ? horizontalLightBottom : downTop;
		const rightTop = lines.right === 'double' ? horizontalLightBottom : downTop;
		fillBox(context, x, y, verticalDoubleLeft, leftTop, verticalLightLeft, height);
		fillBox(context, x, y, verticalLightRight, rightTop, verticalDoubleRight, height);
	}

	if (lines.left === 'light') {
		fillBox(context, x, y, 0, horizontalLightTop, leftRight, horizontalLightBottom);
	} else if (lines.left === 'heavy') {
		fillBox(context, x, y, 0, horizontalHeavyTop, leftRight, horizontalHeavyBottom);
	} else if (lines.left === 'double') {
		const topRight = lines.up === 'double' ? verticalLightLeft : leftRight;
		const bottomRight = lines.down === 'double' ? verticalLightLeft : leftRight;
		fillBox(context, x, y, 0, horizontalDoubleTop, topRight, horizontalLightTop);
		fillBox(context, x, y, 0, horizontalLightBottom, bottomRight, horizontalDoubleBottom);
	}
}

function drawPowerline(
	context: CanvasRenderingContext2D,
	codepoint: number,
	x: number,
	y: number,
	geometry: SpriteGeometry,
): void {
	const { width, height, boxThickness } = geometry;
	const points =
		codepoint === 0xe0b0 || codepoint === 0xe0b1
			? ([
					[0, 0],
					[width, height / 2],
					[0, height],
				] as const)
			: ([
					[width, 0],
					[0, height / 2],
					[width, height],
				] as const);

	context.beginPath();
	context.moveTo(x + points[0][0], y + points[0][1]);
	context.lineTo(x + points[1][0], y + points[1][1]);
	context.lineTo(x + points[2][0], y + points[2][1]);
	if (codepoint === 0xe0b0 || codepoint === 0xe0b2) {
		context.closePath();
		context.fill();
		return;
	}
	context.save();
	context.lineCap = 'butt';
	context.lineJoin = 'miter';
	context.lineWidth = boxThickness;
	context.strokeStyle = context.fillStyle;
	context.stroke();
	context.restore();
}

function drawBlockElement(
	context: CanvasRenderingContext2D,
	codepoint: number,
	x: number,
	y: number,
	geometry: SpriteGeometry,
): void {
	const { width, height } = geometry;
	if (codepoint === 0x2580) {
		fillAlignedBlock(context, x, y, width, height, 'upper', 1, 1 / 2);
	} else if (codepoint >= 0x2581 && codepoint <= 0x2587) {
		fillAlignedBlock(context, x, y, width, height, 'lower', 1, (codepoint - 0x2580) / 8);
	} else if (codepoint === 0x2588) {
		fillBox(context, x, y, 0, 0, width, height);
	} else if (codepoint >= 0x2589 && codepoint <= 0x258f) {
		fillAlignedBlock(context, x, y, width, height, 'left', (0x2590 - codepoint) / 8, 1);
	} else if (codepoint === 0x2590) {
		fillAlignedBlock(context, x, y, width, height, 'right', 1 / 2, 1);
	} else if (codepoint >= 0x2591 && codepoint <= 0x2593) {
		fillShadedBlock(context, x, y, width, height, (codepoint - 0x2590) / 4);
	} else if (codepoint === 0x2594) {
		fillAlignedBlock(context, x, y, width, height, 'upper', 1, 1 / 8);
	} else if (codepoint === 0x2595) {
		fillAlignedBlock(context, x, y, width, height, 'right', 1 / 8, 1);
	} else {
		drawQuadrants(context, codepoint, x, y, width, height);
	}
}

function fillAlignedBlock(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	cellWidth: number,
	cellHeight: number,
	alignment: 'upper' | 'lower' | 'left' | 'right',
	widthFraction: number,
	heightFraction: number,
): void {
	const width = Math.round(cellWidth * widthFraction);
	const height = Math.round(cellHeight * heightFraction);
	const left = alignment === 'right' ? cellWidth - width : 0;
	const top = alignment === 'lower' ? cellHeight - height : 0;
	fillBox(context, x, y, left, top, left + width, top + height);
}

function fillShadedBlock(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	opacity: number,
): void {
	context.save();
	const sourceAlpha = Number.isFinite(context.globalAlpha) ? context.globalAlpha : 1;
	context.globalAlpha = sourceAlpha * opacity;
	fillBox(context, x, y, 0, 0, width, height);
	context.restore();
}

function drawQuadrants(
	context: CanvasRenderingContext2D,
	codepoint: number,
	x: number,
	y: number,
	width: number,
	height: number,
): void {
	const masks = [0b0100, 0b1000, 0b0001, 0b1101, 0b1001, 0b0111, 0b1011, 0b0010, 0b0110, 0b1110];
	const mask = masks[codepoint - 0x2596] ?? 0;
	const leftHalfRight = Math.round(width / 2);
	const rightHalfLeft = width - Math.round(width / 2);
	const topHalfBottom = Math.round(height / 2);
	const bottomHalfTop = height - Math.round(height / 2);

	if ((mask & 0b0001) !== 0) {
		fillBox(context, x, y, 0, 0, leftHalfRight, topHalfBottom);
	}
	if ((mask & 0b0010) !== 0) {
		fillBox(context, x, y, rightHalfLeft, 0, width, topHalfBottom);
	}
	if ((mask & 0b0100) !== 0) {
		fillBox(context, x, y, 0, bottomHalfTop, leftHalfRight, height);
	}
	if ((mask & 0b1000) !== 0) {
		fillBox(context, x, y, rightHalfLeft, bottomHalfTop, width, height);
	}
}

function drawCornerTriangle(
	context: CanvasRenderingContext2D,
	codepoint: number,
	x: number,
	y: number,
	geometry: SpriteGeometry,
): void {
	const { width, height } = geometry;
	let points: readonly [
		readonly [number, number],
		readonly [number, number],
		readonly [number, number],
	];
	if (codepoint === 0x25e2) {
		points = [
			[0, height],
			[width, height],
			[width, 0],
		];
	} else if (codepoint === 0x25e3) {
		points = [
			[0, 0],
			[0, height],
			[width, height],
		];
	} else if (codepoint === 0x25e4) {
		points = [
			[0, 0],
			[0, height],
			[width, 0],
		];
	} else {
		points = [
			[0, 0],
			[width, height],
			[width, 0],
		];
	}
	context.beginPath();
	context.moveTo(x + points[0][0], y + points[0][1]);
	context.lineTo(x + points[1][0], y + points[1][1]);
	context.lineTo(x + points[2][0], y + points[2][1]);
	context.closePath();
	context.fill();
}

function fillBox(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	left: number,
	top: number,
	right: number,
	bottom: number,
): void {
	if (right <= left || bottom <= top) return;
	context.fillRect(x + left, y + top, right - left, bottom - top);
}

function saturatingHalf(size: number, thickness: number): number {
	return Math.floor(Math.max(0, size - thickness) / 2);
}

function isBetween(value: number, start: number, end: number): boolean {
	return value >= start && value <= end;
}
