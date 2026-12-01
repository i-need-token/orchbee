import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import type { CodeEditorTextHandle } from '../../../../../../../../../code-editor';
import type { FileOverlayEditorHost } from '../../../../../../../file-overlay-contract';
import { asksTabSize, changeTabSize } from '../../../utils/tab-size-commands';

/** The editor's actions that change how the file indents from now on, in VS Code's order. */
const VIEW_ACTIONS = [
	'editor.action.indentUsingSpaces',
	'editor.action.indentUsingTabs',
	'editor.action.changeTabDisplaySize',
];

/** Those that read or change the file's own whitespace. */
const CONVERT_ACTIONS = [
	'editor.action.detectIndentation',
	'editor.action.indentationToSpaces',
	'editor.action.indentationToTabs',
	'editor.action.trimTrailingWhitespace',
];

/** VS Code's pick of indentation commands, which runs the one chosen in the editor. */
export async function changeIndentation({
	context,
	handle,
	intl,
	quickInput,
	title,
}: {
	readonly context: ActionExecutionContext;
	readonly handle: CodeEditorTextHandle;
	readonly intl: IntlShape;
	readonly quickInput: FileOverlayEditorHost['quickInput'];
	/** The pick's accessible name. */
	readonly title: string;
}): Promise<ActionResult<void>> {
	const offered = new Map(handle.supportedActions().map((action) => [action.id, action]));
	const items = (ids: readonly string[]) =>
		ids.flatMap((id) => {
			const action = offered.get(id);
			if (action === undefined) return [];
			const { alias, label } = action;
			const description = alias === label ? undefined : alias;
			return [{ description, id, kind: 'item' as const, label, value: action }];
		});
	const { infoRowIndentationGroup, infoRowSelectAction } = fileOverlayMessages;
	const outcome = await quickInput.pick({
		entries: [
			{
				kind: 'separator',
				label: intl.formatMessage(infoRowIndentationGroup, { group: 'view' }),
			},
			...items(VIEW_ACTIONS),
			{
				kind: 'separator',
				label: intl.formatMessage(infoRowIndentationGroup, { group: 'convert' }),
			},
			...items(CONVERT_ACTIONS),
		],
		// VS Code finds a command by its English name as well.
		matchOnDescription: true,
		placeholder: intl.formatMessage(infoRowSelectAction),
		signal: context.signal,
		title,
	});
	if (outcome.kind === 'cancelled') return { kind: 'cancelled' };
	const { id, label } = outcome.value;
	if (asksTabSize(id))
		return changeTabSize({ commands: handle, context, id, intl, quickInput, title: label });
	context.markCommitted();
	handle.focus();
	handle.run(id);
	return { kind: 'completed' };
}
