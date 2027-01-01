import type {
	ActionExecution,
	ActionInputValidation,
	ActionInvocation,
	ActionSignature,
} from '@orchbee/actions';

import type { FileResource } from '../file-session';
import {
	FILE_GIT_REF,
	type FileTabChangeInput,
	type FileTabMarkdownPreviewInput,
	type FileTabSide,
} from './file-tab-inputs';

/**
 * The overlay's Actions that other features run: the views, terminal links and pickers open files
 * through them, never through the overlay's state. The Workbench registers them for the shown
 * Workspace's overlay while the window offers the File Bar; Change Language Mode, and Go to Line,
 * which Quick Open's `:` hands over to, exist while the overlay shows a text editor.
 */
export const FILE_OVERLAY_ACTION_IDS = {
	changeLanguageMode: 'code-editor.language-mode.change',
	goToLine: 'code-editor.position.go-to',
	openFile: 'file-overlay.file.open',
} as const;

/**
 * VS Code's commands of breadcrumbs, the path over the active tab's content. The Workbench registers
 * them while the window offers the File Bar and binds VS Code's keys to them; the toggle is also in
 * the menu of the editor's sticky lines.
 */
export const FILE_OVERLAY_BREADCRUMBS_ACTION_IDS = {
	focus: 'file-overlay.breadcrumbs.focus',
	focusAndSelect: 'file-overlay.breadcrumbs.focus-and-select',
	toggle: 'file-overlay.breadcrumbs.toggle',
} as const;

/**
 * VS Code's Git commands on the file of the overlay's editor, which exist while an editor they act
 * on shows; the Workbench binds VS Code's keys to them.
 */
export const FILE_OVERLAY_GIT_ACTION_IDS = {
	revertRanges: 'file-overlay.ranges.revert',
	stage: 'file-overlay.file.stage',
	stageRanges: 'file-overlay.ranges.stage',
	unstage: 'file-overlay.file.unstage',
	unstageRanges: 'file-overlay.ranges.unstage',
} as const;

/**
 * VS Code's Commit and Cancel on a commit message, which exist while the overlay shows the message.
 */
export const FILE_OVERLAY_COMMIT_MESSAGE_ACTION_IDS = {
	accept: 'file-overlay.commit-message.accept',
	discard: 'file-overlay.commit-message.discard',
} as const;

/**
 * VS Code's Restore Contents on an entry of a file's local history that the overlay shows, which the
 * Workbench registers while the window has local history.
 */
export const FILE_OVERLAY_LOCAL_HISTORY_ACTION_IDS = {
	restore: 'file-overlay.local-history.restore',
} as const;

/**
 * VS Code's Quick Diff in a file's editor, whose changes exist while the overlay shows a file with a
 * version in Git; the Workbench binds VS Code's keys to them.
 */
export const FILE_OVERLAY_QUICK_DIFF_ACTION_IDS = {
	close: 'file-overlay.quick-diff.close',
	goToNext: 'file-overlay.quick-diff.go-to-next',
	goToPrevious: 'file-overlay.quick-diff.go-to-previous',
	revert: 'file-overlay.quick-diff.revert',
	showNext: 'file-overlay.quick-diff.show-next',
	showPrevious: 'file-overlay.quick-diff.show-previous',
	stage: 'file-overlay.quick-diff.stage',
	toggleFocus: 'file-overlay.quick-diff.toggle-focus',
} as const;

/**
 * VS Code's commands of a diff, which exist while the overlay's active tab shows one or a list of
 * them; the Workbench binds VS Code's keys to them.
 */
export const FILE_OVERLAY_DIFF_ACTION_IDS = {
	goToNextChange: 'file-overlay.diff.go-to-next-change',
	goToPreviousChange: 'file-overlay.diff.go-to-previous-change',
	openSide: 'file-overlay.diff.open-side',
} as const;

/**
 * VS Code's Markdown commands, which exist while the overlay's active tab shows Markdown text or a
 * Markdown preview; the Workbench binds VS Code's keys to them.
 */
export const FILE_OVERLAY_MARKDOWN_ACTION_IDS = {
	openPreview: 'markdown-preview.preview.open',
	openPreviewToSide: 'markdown-preview.preview.open-to-side',
	openSource: 'markdown-preview.source.open',
	refresh: 'markdown-preview.preview.refresh',
	reopenAsPreview: 'markdown-preview.editor.reopen-as-preview',
	reopenAsSource: 'markdown-preview.editor.reopen-as-source',
	toggleLock: 'markdown-preview.preview.toggle-lock',
	togglePreview: 'markdown-preview.editor.toggle-preview',
} as const;

/**
 * Open in Browser on the tab of an HTML file, which the Workbench registers while the window opens files
 * as web pages.
 */
export const FILE_OVERLAY_PAGE_ACTION_IDS = {
	openInBrowser: 'file-overlay.tab.open-in-browser',
} as const;

/**
 * VS Code's image preview commands, which exist while the overlay's active tab shows an image, or an
 * SVG's text.
 */
export const FILE_OVERLAY_IMAGE_ACTION_IDS = {
	actualSize: 'image-preview.zoom-level.actual-size',
	fit: 'image-preview.zoom-level.fit',
	next: 'image-preview.image.next',
	previous: 'image-preview.image.previous',
	reopenAsPreview: 'image-preview.editor.reopen-as-preview',
	reopenAsText: 'image-preview.editor.reopen-as-text',
	selectZoomLevel: 'image-preview.zoom-level.select',
	zoomIn: 'image-preview.image.zoom-in',
	zoomOut: 'image-preview.image.zoom-out',
} as const;

/** What Go to Line's field opens with, as typed after Quick Open's `:`; undefined for nothing. */
export interface FileOverlayGoToLineInput {
	readonly value: string;
}

/** An entry of a file's local history, in the Workspace whose overlay shows it. */
export interface FileOverlayLocalHistoryInput {
	readonly entry: string;
	readonly resource: FileResource;
	/** The terminal whose files these are, by its Presentation; absent for the Workspace's own. */
	readonly terminal?: string | undefined;
	readonly workspaceId: string;
}

/** A range of a text file by its 1-based lines and columns, as Monaco's. */
export interface FileTextRange {
	readonly endColumn: number;
	readonly endLineNumber: number;
	readonly startColumn: number;
	readonly startLineNumber: number;
}

/**
 * A gesture that opens a file outside the Workspace's root: a drop of the system's own files, a
 * terminal link the person follows, or a pick in Quick Open, from its history or as a typed path, in
 * the folder a breadcrumb opens, or of a file open in a tab, to compare.
 */
type FileOverlayOpenGrant = 'os-open' | 'quick-open' | 'terminal-link';

/** The editors an open asks for by name; a Markdown preview starts at a place, so it has its own ask. */
const OPEN_EDITORS = [
	'html-preview',
	'image-preview',
	'pdf-preview',
	'search-editor',
	'text-editor',
	'video-preview',
] as const;

type FileOverlayOpenEditor = (typeof OPEN_EDITORS)[number];

/**
 * A file, a Markdown file's preview, a new file, a comparison, or a change Source Control or the
 * Timeline opens, to show in the shown Workspace's overlay, and how it opens. Callers name it through
 * the catalog, which types the open Action's input.
 */
type FileOverlayOpenInput = {
	/**
	 * Gives the active tab the keys once the overlay shows the file, as VS Code focuses the editor it
	 * opens; false leaves the keys where they are, as VS Code's `preserveFocus` does.
	 */
	readonly focus: boolean;
	/**
	 * The open tab whose files these are, as what a tab shows opens them: a new tab reads them where
	 * that one does, in its session and on its machine. It goes ahead of `terminal`.
	 */
	readonly from?: string | undefined;
	/**
	 * Opens a preview tab, which the next preview open replaces, as a single click in a view does;
	 * false opens a pinned tab, or pins the file's preview tab.
	 */
	readonly preview: boolean;
	/**
	 * The terminal whose files these are, by its Presentation, as the File Bar that follows it shows
	 * them: a new tab reads them on the machine that runs it. Null or absent for the Workspace's own.
	 */
	readonly terminal?: string | null | undefined;
	/** The Workspace whose overlay opens the file: the shown one, or the Action does nothing. */
	readonly workspaceId: string;
} & (
	| {
			/** A change's diff, or a group's or a commit's changes, with the tab's title. */
			readonly change: FileTabChangeInput;
			/** Admits files outside the Workspace's root that the diff shows; as a file's. */
			readonly grant?: FileOverlayOpenGrant | undefined;
			/**
			 * Reveals this range's first line in the middle of the diff once it shows, as VS Code's
			 * replace preview reveals the match it opens at.
			 */
			readonly selection?: FileTextRange | undefined;
	  }
	| {
			/** The place of the document that the preview starts at; absent, where it was left. */
			readonly fragment?: string | undefined;
			readonly grant?: FileOverlayOpenGrant | undefined;
			/** A Markdown file's preview in a tab of its own. */
			readonly markdownPreview: FileTabMarkdownPreviewInput;
			/**
			 * Stands the preview right of the Panel that shows the tab `from`, in the same Tab, where that
			 * Panel can be split; the preview opens as any other elsewhere.
			 */
			readonly toSide?: boolean | undefined;
	  }
	| {
			/**
			 * Accepts this side of every merge conflict in the file's text, which stays unsaved, as VS
			 * Code's Accept All Current and Accept All Incoming do from Source Control.
			 */
			readonly acceptConflicts?: 'current' | 'incoming' | undefined;
			/**
			 * Shows the Markdown file's preview in place of its text, from this place of the document
			 * on, as VS Code opens a link of a preview that took its editor's place.
			 */
			readonly asMarkdownPreview?: { readonly fragment: string | null } | undefined;
			/**
			 * Puts the file's tab before the tab with this id, or last for null, as a drop on the row does;
			 * absent, a new tab goes right of the active one and an open one stays in its place.
			 */
			readonly before?: string | null | undefined;
			/**
			 * Puts a cursor at each of these ranges in the tab's text editor once it shows the file,
			 * the first one's the primary, and leaves the view where it is, as VS Code's Add Cursors at
			 * Search Results does. They go ahead of `selection`.
			 */
			readonly cursors?: readonly FileTextRange[] | undefined;
			/**
			 * Shows the file in this editor, or in the preview its name has; otherwise its name says, as
			 * VS Code opens a `.code-search` file in a search editor and a picture in the image preview,
			 * and a place of its text asks for the text. Where the file's tab shows it in another editor,
			 * this one takes its place, except a preview of no text the place of unsaved text.
			 */
			readonly editor?: FileOverlayOpenEditor | undefined;
			/**
			 * Admits a file outside the Workspace's root by the gesture that picked it; without it, the
			 * file must be inside the root or already open.
			 */
			readonly grant?: FileOverlayOpenGrant | undefined;
			/** The file as the Workspace's file session names it: its path and the key it compares by. */
			readonly resource: FileResource;
			/**
			 * Selects this range in the tab's text editor once it shows the file, revealed in the
			 * middle, as VS Code's `selection` editor option does.
			 */
			readonly selection?: FileTextRange | undefined;
	  }
	| {
			/** Puts a cursor at each of these ranges; as a file's. */
			readonly cursors?: readonly FileTextRange[] | undefined;
			/** Selects this range; as a file's. */
			readonly selection?: FileTextRange | undefined;
			/** A new file by the name its tab is numbered by; one that no tab shows opens empty. */
			readonly untitled: string;
	  }
);

export interface FileOverlayActionCatalog {
	readonly [FILE_OVERLAY_ACTION_IDS.openFile]: ActionSignature<FileOverlayOpenInput>;
}

/**
 * Runs the open Action through the adapter that registered it. The actions runtime refuses a
 * catalog's Action to any other adapter, one a caller makes for this catalog too, so the Workbench,
 * which registers it, hands this to each feature that opens files.
 */
export type FileOverlayOpenFile = (
	input: FileOverlayOpenInput,
	invocation: ActionInvocation,
) => ActionExecution<void>;

function isRecord(input: unknown): input is Readonly<Record<string, unknown>> {
	return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function isName(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0;
}

function fileResource(input: unknown): FileResource | null {
	if (!isRecord(input)) return null;
	const { key, path } = input;
	return isName(key) && isName(path) ? { key, path } : null;
}

function markdownPreview(input: unknown): FileTabMarkdownPreviewInput | null {
	if (!isRecord(input) || typeof input['locked'] !== 'boolean') return null;
	const { kind, locked } = input;
	const resource = fileResource(input['resource']);
	return kind === 'markdown-preview' && resource !== null ? { kind, locked, resource } : null;
}

/** Where a preview starts; undefined for no preview, null for one malformed. */
function markdownStart(input: unknown): { readonly fragment: string | null } | null | undefined {
	if (input === undefined) return undefined;
	if (!isRecord(input)) return null;
	const { fragment } = input;
	return fragment === null || typeof fragment === 'string' ? { fragment } : null;
}

function isConflictSide(value: unknown): value is 'current' | 'incoming' {
	return value === 'current' || value === 'incoming';
}

function isGitRef(value: unknown): value is string {
	return typeof value === 'string' && FILE_GIT_REF.test(value);
}

function changeSide(input: unknown): FileTabSide | null {
	if (!isRecord(input)) return null;
	const resource = fileResource(input['resource']);
	const { entry, kind, name, purpose, ref, repository, side } = input;
	if (kind === 'untitled') return isName(name) ? { kind, name } : null;
	if (resource === null) return null;
	if (kind === 'empty' || kind === 'file' || kind === 'replace') return { kind, resource };
	if (kind === 'history') return isName(entry) ? { entry, kind, resource } : null;
	if (kind === 'conflicts') return isConflictSide(side) ? { kind, resource, side } : null;
	if (kind === 'disk') {
		return purpose === 'conflict' || purpose === 'saved' ? { kind, purpose, resource } : null;
	}
	return kind === 'git' && isGitRef(ref) && isName(repository)
		? { kind, ref, repository, resource }
		: null;
}

function change(input: unknown): FileTabChangeInput | null {
	if (!isRecord(input) || !isName(input['title'])) return null;
	const { commit, group, kind, left, parent, repository, reveal, title, untracked } = input;
	if (kind === 'commit-diff' || kind === 'multi-diff' || kind === 'stash-diff') {
		if (!isName(repository) || (reveal !== null && !isName(reveal))) return null;
		if (kind === 'stash-diff') {
			return isGitRef(commit) && isGitRef(parent) && (untracked === null || isGitRef(untracked))
				? { commit, kind, parent, repository, reveal: null, title, untracked }
				: null;
		}
		if (kind === 'commit-diff') {
			return isGitRef(commit) && (parent === null || isGitRef(parent))
				? { commit, kind, parent, repository, reveal, title }
				: null;
		}
		return group === 'index' || group === 'merge' || group === 'workingTree'
			? { group, kind, repository, reveal, title }
			: null;
	}
	const right = changeSide(input['right']);
	const leftSide = left === null ? null : changeSide(left);
	return kind === 'change' && right !== null && (left === null || leftSide !== null)
		? { kind, left: leftSide, right, title }
		: null;
}

function isEditor(value: unknown): value is FileOverlayOpenEditor {
	return OPEN_EDITORS.some((editor) => editor === value);
}

function isLineOrColumn(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

/** A range whose start comes no later than its end; undefined for none, null for one malformed. */
function textRange(input: unknown): FileTextRange | null | undefined {
	if (input === undefined) return undefined;
	if (!isRecord(input)) return null;
	const { endColumn, endLineNumber, startColumn, startLineNumber } = input;
	if (
		!isLineOrColumn(startLineNumber) ||
		!isLineOrColumn(startColumn) ||
		!isLineOrColumn(endLineNumber) ||
		!isLineOrColumn(endColumn)
	) {
		return null;
	}
	const ordered =
		startLineNumber < endLineNumber ||
		(startLineNumber === endLineNumber && startColumn <= endColumn);
	return ordered ? { endColumn, endLineNumber, startColumn, startLineNumber } : null;
}

/** Ranges for cursors, at least one; undefined for none, null for any malformed. */
function textRanges(input: unknown): readonly FileTextRange[] | null | undefined {
	if (input === undefined) return undefined;
	if (!Array.isArray(input) || input.length === 0) return null;
	const ranges: FileTextRange[] = [];
	for (const each of input) {
		const range = textRange(each);
		if (range === null || range === undefined) return null;
		ranges.push(range);
	}
	return ranges;
}

const HISTORY_FAILURE = {
	code: 'expected-file-overlay-local-history-input',
	success: false,
} as const;

export const fileOverlayLocalHistoryInput: ActionInputValidation<FileOverlayLocalHistoryInput> = {
	name: 'FileOverlayLocalHistoryInput',
	parse: (input) => {
		const resource = isRecord(input) ? fileResource(input['resource']) : null;
		if (!isRecord(input) || resource === null) return HISTORY_FAILURE;
		const { entry, terminal, workspaceId } = input;
		if (terminal !== undefined && !isName(terminal)) return HISTORY_FAILURE;
		return isName(entry) && isName(workspaceId)
			? { data: { entry, resource, terminal, workspaceId }, success: true }
			: HISTORY_FAILURE;
	},
};

export const fileOverlayGoToLineInput: ActionInputValidation<FileOverlayGoToLineInput | undefined> =
	{
		name: 'FileOverlayGoToLineInput',
		parse: (input) => {
			if (input === undefined) return { data: undefined, success: true };
			return isRecord(input) && typeof input['value'] === 'string'
				? { data: { value: input['value'] }, success: true }
				: { code: 'expected-file-overlay-go-to-line-input', success: false };
		},
	};

const FAILURE = { code: 'expected-file-overlay-open-input', success: false } as const;

export const fileOverlayOpenInput: ActionInputValidation<FileOverlayOpenInput> = {
	name: 'FileOverlayOpenInput',
	parse: (input) => {
		if (!isRecord(input)) return FAILURE;
		const { focus, from, preview, terminal, workspaceId } = input;
		if (!isName(workspaceId) || typeof focus !== 'boolean' || typeof preview !== 'boolean') {
			return FAILURE;
		}
		if (terminal !== undefined && terminal !== null && !isName(terminal)) return FAILURE;
		if (from !== undefined && !isName(from)) return FAILURE;
		const { fragment, grant } = input;
		if (
			grant !== undefined &&
			grant !== 'os-open' &&
			grant !== 'quick-open' &&
			grant !== 'terminal-link'
		) {
			return FAILURE;
		}
		const previewed = markdownPreview(input['markdownPreview']);
		if (previewed !== null) {
			const { toSide } = input;
			if (fragment !== undefined && typeof fragment !== 'string') return FAILURE;
			if (toSide !== undefined && typeof toSide !== 'boolean') return FAILURE;
			return {
				data: {
					focus,
					fragment,
					from,
					grant,
					markdownPreview: previewed,
					preview,
					terminal,
					toSide,
					workspaceId,
				},
				success: true,
			};
		}
		const { untitled } = input;
		const resource = fileResource(input['resource']);
		const cursors = textRanges(input['cursors']);
		const selection = textRange(input['selection']);
		if (cursors === null || selection === null) return FAILURE;
		if (isName(untitled)) {
			return {
				data: { cursors, focus, from, preview, selection, terminal, untitled, workspaceId },
				success: true,
			};
		}
		if (resource !== null) {
			const { acceptConflicts, before, editor } = input;
			const asMarkdownPreview = markdownStart(input['asMarkdownPreview']);
			if (asMarkdownPreview === null) return FAILURE;
			if (acceptConflicts !== undefined && !isConflictSide(acceptConflicts)) return FAILURE;
			if (editor !== undefined && !isEditor(editor)) return FAILURE;
			if (before !== undefined && before !== null && !isName(before)) return FAILURE;
			return {
				data: {
					acceptConflicts,
					asMarkdownPreview,
					before,
					cursors,
					editor,
					focus,
					from,
					grant,
					preview,
					resource,
					selection,
					terminal,
					workspaceId,
				},
				success: true,
			};
		}
		const opened = change(input['change']);
		return opened === null
			? FAILURE
			: {
					data: { change: opened, focus, from, grant, preview, selection, terminal, workspaceId },
					success: true,
				};
	},
};
