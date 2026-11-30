import type { editor } from './monaco-entry';

/**
 * VS Code's Change End of Line Sequence on the model `instance` shows now: every line ends in
 * `lineEnding`, as one step of the undo stack. An editor that takes no edits changes nothing.
 */
export function changeLineEnding(
	instance: Pick<editor.IStandaloneCodeEditor, 'getModel' | 'getRawOptions'>,
	{ EndOfLineSequence }: Pick<typeof editor, 'EndOfLineSequence'>,
	lineEnding: 'crlf' | 'lf',
): void {
	const model = instance.getModel();
	if (model === null || instance.getRawOptions().readOnly === true) return;
	model.pushStackElement();
	model.pushEOL(lineEnding === 'crlf' ? EndOfLineSequence.CRLF : EndOfLineSequence.LF);
	model.pushStackElement();
}
