import { z } from 'zod';

import type { CodeEditorMultiDiffViewState } from './components/code-editor-multi-diff-view/MultiDiffController';
import type { CodeEditorOverlayDocuments } from './createCodeEditorFileDocuments';
import type { ImageViewerViewState } from './ImageViewer';
import type { editor } from './monaco-entry';

/** How many selections of a text a position keeps, the main one first. */
const MAXIMUM_SELECTIONS = 100;
/** Lowercasing, which makes a file's key where case is ignored, can lengthen a path. */
const MAXIMUM_KEY_LENGTH = 8192;

const FileKeySchema = z.string().min(1).max(MAXIMUM_KEY_LENGTH);
/** Pixels scrolled away. */
const ScrolledSchema = z.number().int().min(0);

const PlaceSchema = z.strictObject({
	column: z.number().int().min(1),
	line: z.number().int().min(1),
});

const TextPositionSchema = z.strictObject({
	/** Where the first line in sight starts. */
	first: PlaceSchema,
	/** The pixels from the view's top to that line, below zero for a line partly out of sight. */
	firstTop: z.number().int(),
	kind: z.enum(['diff', 'text']),
	left: ScrolledSchema,
	selections: z
		.array(z.strictObject({ cursor: PlaceSchema, start: PlaceSchema }))
		.max(MAXIMUM_SELECTIONS),
});

const ImagePositionSchema = z.strictObject({
	kind: z.literal('image'),
	left: ScrolledSchema,
	scale: z.union([z.literal('fit'), z.number().positive()]),
	top: ScrolledSchema,
});

const ListPositionSchema = z.strictObject({
	/** The file at the top of the view and how far into it. */
	anchor: z.strictObject({ key: FileKeySchema, offset: ScrolledSchema }).nullable(),
	/** The file that takes the keys. */
	focused: FileKeySchema.nullable(),
	kind: z.literal('list'),
	left: ScrolledSchema,
});

/**
 * Where a text, the right side of a diff, an image or a list of diffs was left, in lines, columns and
 * pixels of its own, for a device to keep between runs. It holds no text, and no state of Monaco's.
 */
export const CodeEditorViewPositionSchema = z.discriminatedUnion('kind', [
	ImagePositionSchema,
	ListPositionSchema,
	TextPositionSchema,
]);

export type CodeEditorViewPosition = z.output<typeof CodeEditorViewPositionSchema>;
type TextPosition = z.output<typeof TextPositionSchema>;

/** Where the overlay's editors were left. */
type CodeEditorViews = Pick<
	CodeEditorOverlayDocuments,
	'diffViewStates' | 'imageViewStates' | 'multiDiffViewStates' | 'textViewStates'
>;

function placeOf({
	column,
	lineNumber,
}: editor.IViewState['firstPosition']): TextPosition['first'] {
	return { column, line: lineNumber };
}

function positionAt({ column, line }: TextPosition['first']): editor.IViewState['firstPosition'] {
	return { column, lineNumber: line };
}

function textPosition(
	kind: TextPosition['kind'],
	{ cursorState, viewState }: editor.ICodeEditorViewState,
): TextPosition {
	return {
		first: placeOf(viewState.firstPosition),
		firstTop: Math.round(viewState.firstPositionDeltaTop),
		kind,
		left: Math.max(0, Math.round(viewState.scrollLeft)),
		selections: cursorState.slice(0, MAXIMUM_SELECTIONS).map(({ position, selectionStart }) => ({
			cursor: placeOf(position),
			start: placeOf(selectionStart),
		})),
	};
}

function textViewState({
	first,
	firstTop,
	left,
	selections,
}: TextPosition): editor.ICodeEditorViewState {
	return {
		contributionsState: {},
		cursorState: selections.map(({ cursor, start }) => ({
			inSelectionMode: cursor.line !== start.line || cursor.column !== start.column,
			position: positionAt(cursor),
			selectionStart: positionAt(start),
		})),
		viewState: {
			firstPosition: positionAt(first),
			firstPositionDeltaTop: firstTop,
			scrollLeft: left,
		},
	};
}

/** The left side scrolls with the right one. */
const TEXT_START: TextPosition = {
	first: { column: 1, line: 1 },
	firstTop: 0,
	kind: 'text',
	left: 0,
	selections: [],
};

function imagePosition({
	scale,
	scrollLeft,
	scrollTop,
}: ImageViewerViewState): CodeEditorViewPosition {
	return { kind: 'image', left: Math.round(scrollLeft), scale, top: Math.round(scrollTop) };
}

function listPosition({
	activeKey,
	anchor,
	scrollLeft,
}: CodeEditorMultiDiffViewState): CodeEditorViewPosition {
	return {
		anchor: anchor === null ? null : { key: anchor.key, offset: Math.round(anchor.offset) },
		focused: activeKey,
		kind: 'list',
		left: Math.round(scrollLeft),
	};
}

/**
 * Where the editors under a view state key are while they show, and otherwise where they were left;
 * null before they showed. A file that opens as an image counts as left there.
 */
export function codeEditorViewPosition(
	views: CodeEditorViews,
	key: string,
): CodeEditorViewPosition | null {
	const image = views.imageViewStates.current(key);
	if (image !== undefined) return imagePosition(image);
	const list = views.multiDiffViewStates.current(key);
	if (list !== undefined) return listPosition(list);
	const diff = views.diffViewStates.current(key)?.modified ?? null;
	if (diff !== null) return textPosition('diff', diff);
	const text = views.textViewStates.current(key);
	return text === undefined ? null : textPosition('text', text);
}

/** Has the editors under a view state key show first where a position says. */
export function showAtCodeEditorViewPosition(
	views: CodeEditorViews,
	key: string,
	position: CodeEditorViewPosition,
): void {
	switch (position.kind) {
		case 'diff':
			views.diffViewStates.set(key, {
				modified: textViewState(position),
				original: textViewState(TEXT_START),
			});
			return;
		case 'image': {
			const { left, scale, top } = position;
			views.imageViewStates.set(key, { scale, scrollLeft: left, scrollTop: top });
			return;
		}
		case 'list': {
			const { anchor, focused, left } = position;
			views.multiDiffViewStates.set(key, {
				activeKey: focused,
				anchor,
				files: new Map(),
				scrollLeft: left,
				scrollTop: 0,
			});
			return;
		}
		case 'text':
			views.textViewStates.set(key, textViewState(position));
	}
}
