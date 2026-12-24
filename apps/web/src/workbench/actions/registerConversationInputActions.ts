import {
	createTypedActionRuntime,
	defineAction,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { fileExplorerMessages, workbenchMessages } from '@orchbee/i18n';
import { formatDroppedPaths } from '@orchbee/terminal/dropped-paths';

import type { ConversationInputBox } from '../../agent-conversation-view';
import {
	TERMINAL_ACTION_IDS,
	workbenchTerminalPathsInput,
	workbenchTerminalTextInput,
	type WorkbenchTerminalActionCatalog,
} from './terminal-action-contracts';

const CATEGORY = { id: 'panels', title: workbenchMessages.actionCategoryPanels };
const COMPLETED: ActionResult<void> = { kind: 'completed' };

/**
 * Has a conversation's input box take what the person brings from elsewhere in the window, by the
 * Actions its terminal takes that with, in the terminal's own `scope`: the paths of files and a text,
 * such as a reference to a part of a web page. The box takes them whatever the Agent does, since they
 * only wait there for the person to send. Returns what ends it.
 */
export function registerConversationInputActions(
	runtime: ActionRuntime,
	scope: ActionScope,
	input: ConversationInputBox,
): () => void {
	const typedRuntime = createTypedActionRuntime<WorkbenchTerminalActionCatalog>(runtime);
	const registrations = [
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'conversation-files-add',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context, { paths, platform }) => {
						context.markCommitted();
						input.addFiles(paths, formatDroppedPaths(paths, platform));
						return COMPLETED;
					},
				},
				id: TERMINAL_ACTION_IDS.insertPaths,
				input: workbenchTerminalPathsInput,
				title: fileExplorerMessages.addToConversation,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'conversation-text-add',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context, { text }) => {
						context.markCommitted();
						input.addText(text);
						return COMPLETED;
					},
				},
				id: TERMINAL_ACTION_IDS.insertText,
				input: workbenchTerminalTextInput,
				title: fileExplorerMessages.addToConversation,
			}),
		),
	];
	return () => {
		for (const registration of registrations) registration.dispose();
	};
}
