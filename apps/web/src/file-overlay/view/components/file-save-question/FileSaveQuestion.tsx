import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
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
import { useRef, type ReactNode } from 'react';

import type { FileSaveQuestionProps } from '../../file-overlay-contract';
import styles from './FileSaveQuestion.module.css';

/** How many files the question about several files names, as VS Code's names at most. */
const NAMED_FILES = 10;
const NO_NOTES: readonly string[] = [];

/**
 * VS Code's save question about files with unsaved edits: one file asks about it by name, several
 * list theirs. Save, or Save All, holds the focus so Enter saves, and Esc cancels; where none of the
 * files can be saved, Cancel holds it. The question keeps its words while it fades out, as long as its
 * files stay the same.
 */
export function FileSaveQuestion({
	files,
	finalFocus,
	notes = NO_NOTES,
	onDecide,
	open,
	savable = true,
}: FileSaveQuestionProps): ReactNode {
	const intl = useOrchbeeIntl();
	const cancelButton = useRef<HTMLButtonElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const saveButton = useRef<HTMLButtonElement>(null);
	// Keys that moved on while the question faded out stay there, as with the picker a new file's Save
	// opens.
	const giveFocus = useMemoizedFn((): false => {
		const question = content.current;
		const keys = question?.ownerDocument.activeElement ?? null;
		const movedOn =
			question !== null &&
			keys !== null &&
			keys !== question.ownerDocument.body &&
			!question.contains(keys);
		if (!movedOn) finalFocus?.();
		return false;
	});
	const unnamed = files.length - NAMED_FILES;
	return (
		<AlertDialog
			onOpenChange={(next) => {
				if (!next) onDecide('cancel');
			}}
			open={open}
		>
			<AlertDialogContent
				className={styles['content']}
				finalFocus={finalFocus === undefined ? undefined : giveFocus}
				initialFocus={savable ? saveButton : cancelButton}
				ref={content}
			>
				<AlertDialogHeader>
					<AlertDialogTitle className={styles['title']}>
						{intl.formatMessage(
							savable
								? fileOverlayMessages.saveQuestion
								: fileOverlayMessages.saveQuestionUnsavable,
							{ count: files.length, name: files[0]?.name ?? '' },
						)}
					</AlertDialogTitle>
					<AlertDialogDescription className={styles['description']}>
						{files.length > 1 ? (
							<span className={styles['files']}>
								{files.slice(0, NAMED_FILES).map((file) => (
									<span className={styles['file']} key={file.id}>
										{file.name}
									</span>
								))}
								{unnamed > 0 ? (
									<span className={styles['file']}>
										{intl.formatMessage(fileOverlayMessages.saveQuestionMoreFiles, {
											count: unnamed,
										})}
									</span>
								) : null}
							</span>
						) : null}
						{[...notes, intl.formatMessage(fileOverlayMessages.saveQuestionDetail)].map((line) => (
							<span className={styles['consequence']} key={line}>
								{line}
							</span>
						))}
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter className={styles['footer']}>
					<AlertDialogAction onClick={() => onDecide('discard')} variant='outline'>
						{intl.formatMessage(fileOverlayMessages.saveQuestionDontSave)}
					</AlertDialogAction>
					<AlertDialogCancel ref={cancelButton}>
						{intl.formatMessage(fileOverlayMessages.saveQuestionCancel)}
						<Kbd aria-hidden='true' className={styles['shortcut']}>
							Esc
						</Kbd>
					</AlertDialogCancel>
					{/* A close confirmation focuses its primary action, so Enter saves. */}
					{savable ? (
						<AlertDialogAction onClick={() => onDecide('save')} ref={saveButton}>
							{intl.formatMessage(
								files.length > 1
									? fileOverlayMessages.saveQuestionSaveAll
									: fileOverlayMessages.saveQuestionSave,
							)}
							<Kbd aria-hidden='true' className={styles['shortcut']}>
								Enter
							</Kbd>
						</AlertDialogAction>
					) : null}
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
