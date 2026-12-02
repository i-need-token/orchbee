import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useState, type RefObject } from 'react';

import { codeEditorDisplay } from '../../code-editor-display';
import {
	COMPACT_EDITOR_PARTS,
	SHOWN_EDITOR_PARTS,
	TOP_ROOM,
	type CodeEditorParts,
} from '../../code-editor-parts';
import type { CodeEditorTextHandle } from '../../code-editor-text-handle';
import { followCodeEditorDisplay } from '../../followCodeEditorDisplay';
import type { editor } from '../../monaco-entry';
import { offerEditorContextMenu } from '../../offerEditorContextMenu';
import { onceLaidOut } from '../../onceLaidOut';
import { textEditorHandle, type TextEditorHandleRuntime } from '../../textEditorHandle';
import { followWordWrap } from '../../word-wrap';

/** VS Code's Output panel's editor, with the text editor's menu and layout. */
const OUTPUT_EDITOR_OPTIONS = {
	...SHOWN_EDITOR_PARTS,
	automaticLayout: true,
	colorDecorators: false,
	contextmenu: false,
	domReadOnly: true,
	folding: false,
	glyphMargin: false,
	lineDecorationsWidth: 20,
	lineNumbers: 'off',
	minimap: { enabled: false },
	model: null,
	readOnly: true,
	renderLineHighlight: 'none',
	roundedSelection: false,
	rulers: [],
	scrollBeyondLastLine: false,
	unicodeHighlight: {
		ambiguousCharacters: false,
		invisibleCharacters: false,
		nonBasicASCII: false,
	},
	wordWrap: 'on',
} satisfies editor.IStandaloneEditorConstructionOptions;

/** What the Output panel's editor shows around its text, which has no line numbers. */
const OUTPUT_EDITOR_PARTS: CodeEditorParts = {
	compact: { ...COMPACT_EDITOR_PARTS, ...TOP_ROOM.compact },
	shown: () => ({
		...TOP_ROOM.shown,
		lineDecorationsWidth: OUTPUT_EDITOR_OPTIONS.lineDecorationsWidth,
		lineNumbers: OUTPUT_EDITOR_OPTIONS.lineNumbers,
		overviewRulerLanes: OUTPUT_EDITOR_OPTIONS.overviewRulerLanes,
		renderLineHighlight: OUTPUT_EDITOR_OPTIONS.renderLineHighlight,
		scrollbar: OUTPUT_EDITOR_OPTIONS.scrollbar,
		showFoldingControls: OUTPUT_EDITOR_OPTIONS.showFoldingControls,
	}),
};

/** What the hook needs of Monaco, from what `loadCodeEditor` resolves to. */
export interface OutputEditorRuntime extends TextEditorHandleRuntime {
	readonly editor: Pick<typeof editor, 'CursorChangeReason' | 'MouseTargetType' | 'create'> &
		TextEditorHandleRuntime['editor'];
}

interface OutputEditorOptions {
	readonly host: RefObject<HTMLDivElement | null>;
	/** The log to show, or null while the view shows a placeholder instead. */
	readonly model: editor.ITextModel | null;
	/** The editor's accessible name. */
	readonly name: string;
	/** Receives the editor's handle once it exists, and null as it goes. */
	readonly onHandle: (handle: CodeEditorTextHandle | null) => void;
	readonly runtime: OutputEditorRuntime;
}

function revealLastLine(instance: editor.ICodeEditor): void {
	const model = instance.getModel();
	if (model === null) return;
	const lineNumber = model.getLineCount();
	instance.revealPosition({ column: model.getLineMaxColumn(lineNumber), lineNumber });
}

/**
 * One Monaco editor in `host` for as long as the view is mounted, which shows a log from its end and
 * stays there as it grows, as VS Code's Output panel does, until the person moves the cursor to
 * another line than the last.
 */
export function useOutputEditor({
	host,
	model,
	name,
	onHandle,
	runtime,
}: OutputEditorOptions): void {
	const [instance, setInstance] = useState<editor.IStandaloneCodeEditor | null>(null);
	const announce = useMemoizedFn((handle: CodeEditorTextHandle | null): void => onHandle(handle));

	useLayoutEffect(() => {
		const element = host.current;
		if (element === null) return undefined;
		const { CursorChangeReason } = runtime.editor;
		const created = runtime.editor.create(element, OUTPUT_EDITOR_OPTIONS);
		const stopDisplay = followCodeEditorDisplay(
			codeEditorDisplay,
			(options) => created.updateOptions({ ...options, minimap: OUTPUT_EDITOR_OPTIONS.minimap }),
			[created],
			OUTPUT_EDITOR_PARTS,
		);
		let follows = true;
		const listeners = [
			followWordWrap(created),
			offerEditorContextMenu(created, runtime.editor),
			created.onDidChangeCursorPosition(({ position, reason }) => {
				if (reason !== CursorChangeReason.Explicit) return;
				follows = position.lineNumber === created.getModel()?.getLineCount();
			}),
			created.onDidChangeModelContent(() => {
				if (follows) revealLastLine(created);
			}),
		];
		setInstance(created);
		announce(textEditorHandle(created, runtime));
		return () => {
			announce(null);
			stopDisplay();
			for (const listener of listeners) listener.dispose();
			created.dispose();
		};
	}, [announce, host, runtime]);

	useLayoutEffect(() => {
		if (instance === null || model === null) return undefined;
		instance.setModel(model);
		return onceLaidOut(
			instance,
			() => instance.layout(),
			() => revealLastLine(instance),
		);
	}, [instance, model]);

	useLayoutEffect(() => {
		instance?.updateOptions({ ariaLabel: name });
	}, [instance, name]);
}
