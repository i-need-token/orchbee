import {
	ActiveScreen,
	CursorShape,
	encodeTerminalFrame,
	RowPromptClass,
	SemanticContent,
	TerminalFrameKind,
	type AttachmentId,
	type HostEpoch,
	type TerminalFrame,
} from '@orchbee/terminal-protocol';

import type { DemoRaster, DemoStyleTable } from './demo-screen-raster';

type TerminalStyle = TerminalFrame['styles'][number];

/** Where a frame stands in its attachment's order, as the packed store admits frames. */
export interface DemoFramePlace {
	readonly baseRevision: bigint | null;
	readonly generation: bigint;
	readonly kind: 'delta' | 'snapshot';
	readonly revision: bigint;
	readonly sequence: bigint;
}

export interface DemoFrameTarget {
	readonly attachmentId: AttachmentId;
	readonly cellPixelHeight: number;
	readonly cellPixelWidth: number;
	readonly hostEpoch: HostEpoch;
}

/** The window repaints default-coded cells in its theme, so these colors never show. */
const UNPAINTED_DEFAULT_COLORS = {
	backgroundRgb: 0xff_ff_ff,
	cursorRgb: null,
	foregroundRgb: 0,
} as const;

const NO_INTERACTION: TerminalFrame['interaction'] = {
	alternateScroll: false,
	applicationCursorKeys: false,
	applicationKeypad: false,
	bracketedPaste: false,
	focusReporting: false,
	kittyDisambiguateEscapeCodes: false,
	kittyReportAllKeysAsEscapeCodes: false,
	kittyReportAlternateKeys: false,
	kittyReportAssociatedText: false,
	kittyReportEventTypes: false,
	modifyOtherKeys2: false,
	mouseAny: false,
	mouseButton: false,
	mouseNormal: false,
	mouseSgr: false,
	mouseSgrPixels: false,
	mouseUtf8: false,
	mouseUrxvt: false,
	mouseX10: false,
};

/**
 * Encodes the rows `rowIndexes` of a raster as one OBTF frame: every row for a snapshot, the rows
 * that changed for a delta. The frame carries only the styles its rows use.
 */
export function encodeDemoFrame(
	raster: DemoRaster,
	rowIndexes: readonly number[],
	target: DemoFrameTarget,
	place: DemoFramePlace,
	styles: DemoStyleTable,
): Uint8Array<ArrayBuffer> {
	const frameStyles: TerminalStyle[] = [];
	const localStyles = new Map<number, number>();
	const localStyle = (id: number): number => {
		const known = localStyles.get(id);
		if (known !== undefined) return known;
		const index = frameStyles.length;
		frameStyles.push(styles.styleOf(id));
		localStyles.set(id, index);
		return index;
	};
	// A frame with no rows still names one style, as the format expects a table.
	localStyle(0);
	const rowData: TerminalFrame['rowData'] = rowIndexes.map((index) => {
		const row = raster.rows[index];
		if (row === undefined) throw new RangeError(`The demo raster has no row ${index}.`);
		return {
			cells: row.cells.map((cell) => ({
				grapheme: cell.grapheme,
				protected: false,
				semanticContent: SemanticContent.output,
				style: localStyle(cell.style),
				width: cell.width,
			})),
			index,
			promptClass: RowPromptClass.none,
			wrap: false,
			wrapContinuation: false,
		};
	});
	const frame: TerminalFrame = {
		activeScreen: ActiveScreen.primary,
		attachmentId: target.attachmentId,
		baseRevision: place.baseRevision,
		cellPixelHeight: target.cellPixelHeight,
		cellPixelWidth: target.cellPixelWidth,
		columns: raster.columns,
		cursor: {
			blinking: true,
			column: raster.cursor.column,
			row: raster.cursor.row,
			shape: CursorShape.block,
			visible: raster.cursor.visible,
			wideTail: false,
		},
		currentDirectory: null,
		defaultColors: UNPAINTED_DEFAULT_COLORS,
		extensions: [],
		generation: place.generation,
		hostEpoch: target.hostEpoch,
		interaction: raster.interaction ?? NO_INTERACTION,
		kind: place.kind === 'snapshot' ? TerminalFrameKind.snapshot : TerminalFrameKind.delta,
		revision: place.revision,
		rowData,
		rows: raster.rows.length,
		scrollbackRows: 0n,
		sequence: place.sequence,
		styles: frameStyles,
		themeRevision: 0n,
		title: raster.title,
	};
	const encoded = encodeTerminalFrame(frame);
	if (!encoded.ok) throw new Error(`The demo frame does not encode: ${encoded.detail}`);
	// A frame event carries bytes of its own buffer, which a copy guarantees.
	const bytes = new Uint8Array(encoded.value.byteLength);
	bytes.set(encoded.value);
	return bytes;
}
