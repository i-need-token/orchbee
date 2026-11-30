import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useEffect, useLayoutEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type {
	CodeEditorTextHandle,
	loadCodeEditor,
} from '../../../../../../../../../../../../code-editor';
import { FILE_OVERLAY_COMMIT_MESSAGE_ACTION_IDS } from '../../../../../../../../../../../file-overlay-actions';
import {
	useFileOverlayHostCommands,
	useFileOverlayHostEditor,
} from '../../../../../../../../contexts/file-overlay-host-store';
import styles from './FileTabCommitMessage.module.css';

type TextViewProps = ComponentProps<
	Awaited<ReturnType<typeof loadCodeEditor>>['CodeEditorTextView']
>;

interface FileTabCommitMessageProps {
	/** The message's text. */
	readonly document: TextViewProps['document'];
	readonly handle: CodeEditorTextHandle;
	readonly tabId: string;
}

const COMMANDS = [
	{
		command: 'accept',
		// VS Code parity: git.commitMessageAccept.
		id: FILE_OVERLAY_COMMIT_MESSAGE_ACTION_IDS.accept,
		title: sourceControlMessages.commitMessageAccept,
	},
	{
		command: 'discard',
		// VS Code parity: git.commitMessageDiscard.
		id: FILE_OVERLAY_COMMIT_MESSAGE_ACTION_IDS.discard,
		title: sourceControlMessages.commitMessageDiscard,
	},
] as const;

type CommitMessageCommand = (typeof COMMANDS)[number]['command'];

const CATEGORY = { id: 'git', title: sourceControlMessages.actionCategory };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

/**
 * VS Code's Commit and Cancel over a commit message's editor: Commit closes the tab as its close
 * button does, so Git commits with the message saved by then, and Cancel empties and saves the message
 * first, so Git makes no commit. Cancel keeps the tab where the message cannot be emptied or saved.
 */
export function FileTabCommitMessage({
	document,
	handle,
	tabId,
}: FileTabCommitMessageProps): ReactNode {
	const intl = useOrchbeeIntl();
	const commands = useFileOverlayHostCommands();
	const { actionRuntime, actionScope, shortcutLabelForAction } = useFileOverlayHostEditor();
	const [corner] = useState(() => globalThis.document.createElement('div'));
	const execute = useMemoizedFn(
		async (
			command: CommitMessageCommand,
			context: ActionExecutionContext,
		): Promise<ActionResult<void>> => {
			context.markCommitted();
			if (command === 'discard') {
				const state = document.getState();
				if (state.kind !== 'text') return UNCHANGED;
				const { model } = state;
				model.pushStackElement();
				model.pushEditOperations([], [{ range: model.getFullModelRange(), text: '' }], () => null);
				model.pushStackElement();
				if (!(await commands.saveTab(tabId))) return UNCHANGED;
			}
			commands.closeTab(tabId, 'button');
			return COMPLETED;
		},
	);
	useEffect(() => {
		const registrations = COMMANDS.map(({ command, id, title }) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'reject-duplicate',
						concurrencyKey: () => tabId,
						mode: 'foreground',
					},
					getAvailability: () => ENABLED,
					handler: { execute: (context) => execute(command, context) },
					id,
					input: noActionInput,
					title,
				}),
			),
		);
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, execute, tabId]);
	useLayoutEffect(() => handle.showInCorner(corner), [corner, handle]);
	const run = (id: string): void => {
		actionRuntime.execute(id, undefined, { scope: actionScope, source: 'button' });
	};
	/** A button's name with its keys, as VS Code's floating toolbar shows them. */
	const label = (text: string, id: string): string => {
		const shortcut = shortcutLabelForAction(id);
		return shortcut === undefined ? text : `${text} (${shortcut})`;
	};
	const [accept, discard] = COMMANDS;
	const cancelLabel = label(intl.formatMessage(discard.title), discard.id);
	return createPortal(
		<div className={styles['root']} data-slot='file-tab-commit-message'>
			<Button size='xs' onClick={() => run(accept.id)}>
				<ProductIcon name='check' />
				{label(intl.formatMessage(accept.title), accept.id)}
			</Button>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							aria-label={cancelLabel}
							className={styles['cancel']}
							size='icon-xs'
							variant='ghost'
							onClick={() => run(discard.id)}
						/>
					}
				>
					<ProductIcon name='close' />
				</TooltipTrigger>
				<TooltipContent align='end' side='top'>
					{cancelLabel}
				</TooltipContent>
			</Tooltip>
		</div>,
		corner,
	);
}
