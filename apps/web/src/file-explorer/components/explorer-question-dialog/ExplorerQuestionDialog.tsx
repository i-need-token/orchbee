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
	Checkbox,
	Kbd,
} from '@orchbee/ui/components';
import * as React from 'react';

import type {
	ExplorerAnswer,
	ExplorerQuestion,
	ExplorerQuestions,
} from '../../model/ExplorerQuestions';
import styles from './ExplorerQuestionDialog.module.css';

interface ExplorerQuestionDialogProps {
	/**
	 * Where the keys go once the question closes: the tree, or, while it cannot take them, back
	 * where they were.
	 */
	readonly finalFocus: () => HTMLElement | true;
	readonly questions: ExplorerQuestions;
}

/**
 * The Explorer's questions in VS Code's confirmation dialog: the message, the names it is about
 * and what follows from the answer, VS Code's checkbox where it has one, its second button where it
 * has one, Cancel and the primary button. The button the question names takes the keys, so Enter
 * answers it, and Esc cancels. A question that waited for another takes its place in the dialog.
 */
export function ExplorerQuestionDialog({
	finalFocus,
	questions,
}: ExplorerQuestionDialogProps): React.ReactNode {
	const asked = React.useSyncExternalStore(questions.subscribe, questions.getSnapshot);
	// The question keeps its words while it fades out after the person answered it.
	const [shown, setShown] = React.useState<ExplorerQuestion | null>(asked);
	const [checked, setChecked] = React.useState(false);
	if (asked !== null && asked !== shown) {
		setShown(asked);
		setChecked(false);
	}
	const primaryButton = React.useRef<HTMLButtonElement>(null);
	const cancelButton = React.useRef<HTMLButtonElement>(null);
	const giveFocus = useMemoizedFn(finalFocus);
	// The dialog gives a question the keys as it opens; the one after it gets them here.
	const last = React.useRef(asked);
	React.useEffect(() => {
		const follows = last.current !== null && last.current !== asked;
		last.current = asked;
		if (asked === null || !follows) return;
		const button = asked.focus === 'primary' ? primaryButton.current : cancelButton.current;
		button?.focus({ preventScroll: true });
	}, [asked]);
	if (shown === null) return null;
	const primaryFocused = shown.focus === 'primary';
	const answer = (choice: ExplorerAnswer['choice']): void => {
		questions.answer({ checked, choice });
	};
	return (
		<AlertDialog
			onOpenChange={(open) => {
				if (!open) answer('cancel');
			}}
			open={asked !== null}
		>
			<AlertDialogContent
				className={styles['content']}
				finalFocus={giveFocus}
				initialFocus={primaryFocused ? primaryButton : cancelButton}
			>
				<AlertDialogHeader>
					<AlertDialogTitle className={styles['title']}>{shown.message}</AlertDialogTitle>
					{shown.names.length === 0 && shown.detail === '' ? null : (
						<AlertDialogDescription className={styles['description']}>
							{shown.names.length === 0 ? null : (
								<span className={styles['names']}>
									{shown.names.map((name) => (
										<span className={styles['name']} key={name.key}>
											{name.text}
										</span>
									))}
								</span>
							)}
							{shown.detail === '' ? null : (
								<span className={styles['detail']}>{shown.detail}</span>
							)}
						</AlertDialogDescription>
					)}
				</AlertDialogHeader>
				{shown.checkbox === undefined ? null : (
					<label className={styles['checkbox']}>
						<Checkbox checked={checked} onCheckedChange={(next) => setChecked(next)} />
						{shown.checkbox}
					</label>
				)}
				<AlertDialogFooter className={styles['footer']}>
					{shown.secondary === undefined ? null : (
						<AlertDialogAction onClick={() => answer('secondary')} variant='outline'>
							{shown.secondary}
						</AlertDialogAction>
					)}
					<AlertDialogCancel ref={cancelButton}>
						{shown.cancel}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Esc
						</Kbd>
					</AlertDialogCancel>
					<AlertDialogAction onClick={() => answer('primary')} ref={primaryButton}>
						{shown.primary}
						{primaryFocused ? (
							<Kbd aria-hidden='true' className={styles['shortcut']}>
								Enter
							</Kbd>
						) : null}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
