import { gitGraphOperationsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	Kbd,
} from '@orchbee/ui/components';
import { useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';

import type { GitGraphCommands } from '../../operations/GitGraphCommands';
import type { GraphDialog } from '../../operations/types/graph-dialog';
import { GraphDialogCommand } from './components/graph-dialog-command/GraphDialogCommand';
import { GraphDialogPart } from './components/graph-dialog-part/GraphDialogPart';
import styles from './GitGraphDialog.module.css';
import { useDialogFocus } from './hooks/useDialogFocus';

interface GitGraphDialogProps {
	readonly commands: Pick<GitGraphCommands, 'copy' | 'dialog'>;
}

/** Whether Enter belongs to what has the keys: it presses a button, opens a list, or ends a line. */
function takesEnter(target: Element, withControl: boolean): boolean {
	if (target instanceof HTMLTextAreaElement) return !withControl;
	return target.closest('button, a') !== null;
}

/** Whether the keys go where Enter is a part of the answer, so that it does not give it. */
function takesText({ blocks }: GraphDialog): boolean {
	return blocks.some(
		(block) => block.kind === 'plan' || (block.kind === 'text' && block.multiline === true),
	);
}

/** Whether a press outside the dialog would throw away more than a choice or a name. */
function holdsWork(dialog: GraphDialog): boolean {
	return (
		takesText(dialog) || dialog.blocks.some((block) => block.kind === 'checklist' && block.picked)
	);
}

function GraphDialogWindow({
	copy,
	dialog,
	open,
}: {
	readonly copy: GitGraphCommands['copy'];
	readonly dialog: GraphDialog;
	readonly open: boolean;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const content = useRef<HTMLDivElement>(null);
	const { cancelButton, finalFocus, focusField, initialFocus, primaryButton } = useDialogFocus(
		content,
		dialog,
	);
	// What is missing shows once the person went on without it, not while they have yet to answer.
	const [attempted, setAttempted] = useState(false);
	const { blocks, cancel, command, others, primary, summary, title } = dialog;

	const answer = (): void => {
		if (primary.disabled) return;
		const wanted = primary.run();
		if (wanted === null) return;
		setAttempted(true);
		focusField(wanted);
	};
	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		const { target } = event;
		if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.isDefaultPrevented())
			return;
		// A list that is open belongs to the dialog in React alone.
		if (!(target instanceof Element) || !event.currentTarget.contains(target)) return;
		if (takesEnter(target, event.ctrlKey || event.metaKey)) return;
		event.preventDefault();
		// What cannot be taken back is pressed, never entered.
		if (!primary.destructive) answer();
	};

	return (
		<Dialog
			disablePointerDismissal={holdsWork(dialog)}
			open={open}
			onOpenChange={(next) => {
				if (!next) cancel();
			}}
		>
			<DialogContent
				className={styles['surface']}
				closeLabel={intl.formatMessage(gitGraphOperationsMessages.dialogClose)}
				data-slot='git-graph-dialog'
				finalFocus={finalFocus}
				initialFocus={initialFocus}
				ref={content}
				onKeyDown={onKeyDown}
				onKeyDownCapture={(event) => {
					// The key that chose the menu's row may still be down: it answers nothing here.
					if (event.key === 'Enter' && event.repeat) event.preventDefault();
				}}
			>
				<DialogHeader className={styles['header']}>
					<DialogTitle className={styles['title']}>{title}</DialogTitle>
					{summary === null ? null : (
						<DialogDescription className={styles['summary']}>{summary}</DialogDescription>
					)}
				</DialogHeader>
				{blocks.length === 0 && command === null ? null : (
					<div className={styles['body']}>
						{blocks.map((block) => (
							<GraphDialogPart attempted={attempted} block={block} key={block.id} />
						))}
						{command === null ? null : <GraphDialogCommand command={command} copy={copy} />}
					</div>
				)}
				<DialogFooter className={styles['footer']}>
					<Button
						className={styles['action']}
						ref={cancelButton}
						variant='outline'
						onClick={cancel}
					>
						{intl.formatMessage(gitGraphOperationsMessages.dialogCancel)}
						<Kbd aria-hidden='true' className={styles['key']}>
							Esc
						</Kbd>
					</Button>
					{others.map(({ destructive, disabled, id, label, run }) => (
						<Button
							className={styles['action']}
							disabled={disabled}
							key={id}
							variant={destructive ? 'destructive' : 'outline'}
							onClick={() => run()}
						>
							<span className={styles['label']}>{label}</span>
						</Button>
					))}
					<Button
						className={styles['action']}
						disabled={primary.disabled}
						ref={primaryButton}
						variant={primary.destructive ? 'destructive' : 'default'}
						onClick={answer}
					>
						<span className={styles['label']}>{primary.label}</span>
						{primary.destructive || primary.disabled || takesText(dialog) ? null : (
							<Kbd aria-hidden='true' className={styles['key']}>
								Enter
							</Kbd>
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/**
 * The one dialog of a graph: what is about to happen in the words of the person's own branches and
 * commits, the ways to do it, and the Git command it stands for. Enter gives the primary answer
 * unless that loses something, and Escape gives none.
 */
export function GitGraphDialog({ commands }: GitGraphDialogProps): ReactNode {
	const { state, subscribe } = commands.dialog;
	const asked = useSyncExternalStore(subscribe, state);
	// A dialog keeps its words while it fades out after the person answered it.
	const [shown, setShown] = useState(asked);
	if (asked !== null && asked !== shown) setShown(asked);
	return shown === null ? null : (
		<GraphDialogWindow copy={commands.copy} dialog={shown} key={shown.id} open={asked !== null} />
	);
}
