import type { ActionExecutionContext, ActionResult } from '@orchbee/actions';
import { fileOverlayMessages, type IntlShape } from '@orchbee/i18n';

import type { CodeEditorCommands, CodeEditorIndentation } from '../../../../../../../code-editor';
import type { FileOverlayEditorHost } from '../../../../../file-overlay-contract';

/** The sizes VS Code's pick lists. */
const TAB_SIZES = [1, 2, 3, 4, 5, 6, 7, 8];

/** VS Code's commands that ask for a tab size, by identity, and what each does with it. */
const TAB_SIZE_COMMANDS: ReadonlyMap<
	string,
	(indentation: CodeEditorIndentation, size: number) => void
> = new Map([
	['editor.action.changeTabDisplaySize', (indentation, size) => indentation.displayTabs(size)],
	[
		'editor.action.indentUsingSpaces',
		(indentation, size) => indentation.indentUsing('spaces', size),
	],
	['editor.action.indentUsingTabs', (indentation, size) => indentation.indentUsing('tabs', size)],
]);

/** Whether the editor's action `id` asks for a tab size, as Monaco's would in its own quick input. */
export function asksTabSize(id: string): boolean {
	return TAB_SIZE_COMMANDS.has(id);
}

interface TabSizeRequest {
	/** The editor that runs the action. */
	readonly commands: CodeEditorCommands;
	readonly context: ActionExecutionContext;
	/** The editor's action, one that asks for a tab size. */
	readonly id: string;
	readonly intl: IntlShape;
	readonly quickInput: FileOverlayEditorHost['quickInput'];
	/** The pick's accessible name. */
	readonly title: string;
}

/**
 * Runs an action of the editor that asks for a tab size, as VS Code's does: in the window's quick
 * input, the file's own size first, with the editor taking the keys again after.
 */
export async function changeTabSize(request: TabSizeRequest): Promise<ActionResult<void>> {
	const { commands, context, id, intl, quickInput, title } = request;
	const change = TAB_SIZE_COMMANDS.get(id);
	const indentation = commands.changeIndentation();
	if (change === undefined || indentation === null)
		return { code: 'scope-changed', kind: 'blocked' };
	const { configuredTabSize, tabSize } = indentation;
	const describe = (size: number): string | undefined => {
		let kind = 'current';
		if (size === configuredTabSize) kind = size === tabSize ? 'configured' : 'default';
		else if (size !== tabSize) return undefined;
		return intl.formatMessage(fileOverlayMessages.infoRowTabSizeDescription, { kind });
	};
	const outcome = await quickInput.pick({
		activation: { id: String(Math.min(tabSize, TAB_SIZES.length)) },
		entries: TAB_SIZES.map((size) => ({
			description: describe(size),
			id: String(size),
			kind: 'item' as const,
			label: String(size),
			value: size,
		})),
		placeholder: intl.formatMessage(fileOverlayMessages.infoRowTabSizePlaceholder),
		signal: context.signal,
		title,
	});
	commands.focus();
	if (outcome.kind === 'cancelled') return { kind: 'cancelled' };
	context.markCommitted();
	change(indentation, outcome.value);
	return { kind: 'completed' };
}
