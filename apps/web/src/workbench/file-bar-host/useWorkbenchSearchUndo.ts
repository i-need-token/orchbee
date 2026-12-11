import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages, fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { fileTabFile, type FileTabContents } from '../../file-overlay';
import { TextSearchReplaceUndo, type TextSearchUndoPrompt } from '../../file-search';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import type { WorkbenchFileOperations } from './WorkbenchFileOperations';

interface UseWorkbenchSearchUndoOptions {
	readonly actionScope: ActionScope;
	/** The content behind the shown Workspace's tabs; null while no overlay shows them. */
	readonly contents: FileTabContents | null;
	readonly fileOperations: WorkbenchFileOperations;
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	readonly questions: WorkbenchQuestions;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	readonly workspaceId: string | null;
}

const CATEGORY = { id: 'code-editor', title: codeEditorMessages.actionCategory };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };

/**
 * The text editor's Undo while a replace made from the Search view is the newest change of the
 * active tab's file and its editor shows the replace, as VS Code's undo service takes a workspace
 * element back from the editor of one of its files: it asks whether to undo in every file, says when
 * the replace can be taken back only in this one because others changed since, and reports a
 * failure. Otherwise the key goes on to Monaco's own Undo.
 */
export function useWorkbenchSearchUndo({
	actionScope,
	contents,
	fileOperations,
	notifications,
	questions,
	typedRuntime,
	workspaceId,
}: UseWorkbenchSearchUndoOptions): void {
	const intl = useOrchbeeIntl();
	const prompt = useMemoizedFn(
		(label: string): TextSearchUndoPrompt => ({
			ask: async (files, signal) => {
				const answer = await questions.ask(
					{
						answers: [
							intl.formatMessage(fileSearchMessages.undoAllFiles, { count: files }),
							intl.formatMessage(fileSearchMessages.undoThisFile),
						],
						cancel: intl.formatMessage(fileSearchMessages.viewQuestionCancel),
						detail: '',
						message: intl.formatMessage(fileSearchMessages.undoQuestion, { label }),
					},
					signal,
				);
				if (answer === 0) return 'all';
				return answer === 1 ? 'file' : 'cancel';
			},
			changed: (paths) => {
				void notifications.notify({
					message: intl.formatMessage(fileSearchMessages.undoChanged, {
						label,
						names: paths.join(', '),
					}),
					severity: 'warning',
				});
			},
		}),
	);
	const failed = useMemoizedFn((label: string) => {
		void notifications.notify({
			message: intl.formatMessage(fileSearchMessages.undoFailed, { label }),
			severity: 'error',
		});
	});
	React.useEffect(() => {
		if (contents === null || workspaceId === null) return undefined;
		const stack = fileOperations.undo(workspaceId);
		/** The replace the active tab's editor takes back with its Undo, and the file's key. */
		const claimed = (): {
			readonly element: TextSearchReplaceUndo;
			readonly key: string;
		} | null => {
			const { activeId, tabs } = contents.store.state.getState().tabs;
			const tab = tabs.find((each) => each.id === activeId);
			const file = tab === undefined ? null : fileTabFile(tab.input);
			// A search editor's Undo takes back its results, not its file's text.
			if (file === null || tab?.input.kind === 'search-file') return null;
			const { key } = file.resource;
			const state = contents.fileDocument(key, tab?.machine)?.getState();
			if (state?.kind !== 'text') return null;
			const element = stack.newest(key);
			if (!(element instanceof TextSearchReplaceUndo)) return null;
			return element.claims(key, state.model, state.unsaved) ? { element, key } : null;
		};
		const registration = typedRuntime.register(
			actionScope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => `${workspaceId}:search-undo`,
					mode: 'foreground',
				},
				getAvailability: () => (claimed() === null ? HIDDEN : ENABLED),
				handler: {
					execute: async (context) => {
						const target = claimed();
						if (target === null) return { code: 'scope-changed', kind: 'blocked' };
						context.markCommitted();
						const { element, key } = target;
						const outcome = await stack.undoElement(element, (signal) =>
							element.undoInEditor(
								key,
								(each) => stack.newest(each) === element,
								prompt(element.label),
								signal,
							),
						);
						if (outcome.kind === 'failed') failed(outcome.label);
						return { kind: 'completed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.undoSearchReplace,
				input: noActionInput,
				title: fileSearchMessages.undoShortcut,
			}),
		);
		return () => registration.dispose();
	}, [actionScope, contents, failed, fileOperations, prompt, typedRuntime, workspaceId]);
}
