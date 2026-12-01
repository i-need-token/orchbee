import type { loadCodeEditor } from '../../../../code-editor';
import type { ScmCommitInput } from '../../../model/ScmCommitInput';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;
type TextModel = ReturnType<CodeEditorRuntime['editor']['createModel']>;

const textModels = new WeakMap<ScmCommitInput, TextModel>();

/**
 * The text an input's editors share, as VS Code's input keeps one with its repository: it follows the
 * input's message both ways, also while no editor shows it, and so keeps its undo history until the
 * input lets go of it.
 */
export function scmInputTextModel(runtime: CodeEditorRuntime, input: ScmCommitInput): TextModel {
	const kept = textModels.get(input);
	if (kept !== undefined) return kept;
	const model = runtime.editor.createModel(input.value, 'plaintext');
	textModels.set(input, model);
	model.onDidChangeContent(() => input.type(model.getValue()));
	const unsubscribe = input.subscribe(() => {
		model.pushStackElement();
		model.pushEditOperations(
			null,
			[{ range: model.getFullModelRange(), text: input.value }],
			() => null,
		);
	});
	input.onRelease(() => {
		textModels.delete(input);
		unsubscribe();
		model.dispose();
	});
	return model;
}
