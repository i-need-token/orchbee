import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	Kbd,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchQuestion, WorkbenchQuestions } from './model/WorkbenchQuestions';
import styles from './WorkbenchQuestionDialog.module.css';

interface WorkbenchQuestionDialogProps {
	readonly questions: WorkbenchQuestions;
}

/**
 * The window's questions in VS Code's modal dialog: the message and what follows from the answer,
 * then Cancel, the other answers in their order and the primary one, which takes the keys, so Enter
 * answers it and Esc cancels. The keys go back where they were once it closes, unless what the answer
 * opened took them while the dialog faded out.
 */
export function WorkbenchQuestionDialog({
	questions,
}: WorkbenchQuestionDialogProps): React.ReactNode {
	const asked = React.useSyncExternalStore(questions.subscribe, questions.getSnapshot);
	// The question keeps its words while it fades out after the person answered it.
	const [shown, setShown] = React.useState<WorkbenchQuestion | null>(asked);
	if (asked !== null && asked !== shown) setShown(asked);
	const content = React.useRef<HTMLDivElement>(null);
	const primaryButton = React.useRef<HTMLButtonElement>(null);
	const finalFocus = useMemoizedFn((): HTMLElement | boolean => {
		const { activeElement, body } = document;
		const taken =
			content.current !== null &&
			activeElement !== null &&
			activeElement !== body &&
			!content.current.contains(activeElement);
		return taken ? false : (questions.returnFocus() ?? true);
	});
	if (shown === null) return null;
	const [primary, ...others] = shown.answers;
	return (
		<AlertDialog
			onOpenChange={(open) => {
				if (!open) questions.answer(null);
			}}
			open={asked !== null}
		>
			<AlertDialogContent
				className={styles['content']}
				finalFocus={finalFocus}
				initialFocus={primaryButton}
				ref={content}
			>
				<AlertDialogHeader>
					<AlertDialogTitle className={styles['title']}>{shown.message}</AlertDialogTitle>
					{shown.detail === '' ? null : (
						<AlertDialogDescription className={styles['description']}>
							{shown.detail}
						</AlertDialogDescription>
					)}
				</AlertDialogHeader>
				<AlertDialogFooter className={styles['footer']}>
					<AlertDialogCancel>
						{shown.cancel}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Esc
						</Kbd>
					</AlertDialogCancel>
					{others.map((answer, index) => (
						<AlertDialogAction
							key={answer}
							onClick={() => questions.answer(index + 1)}
							variant='outline'
						>
							{answer}
						</AlertDialogAction>
					))}
					{primary === undefined ? null : (
						<AlertDialogAction onClick={() => questions.answer(0)} ref={primaryButton}>
							{primary}
							<Kbd aria-hidden='true' className={styles['shortcut']}>
								Enter
							</Kbd>
						</AlertDialogAction>
					)}
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
