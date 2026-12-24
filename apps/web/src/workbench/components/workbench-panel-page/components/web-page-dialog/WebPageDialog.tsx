import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchWebPageDialog } from '../../../../types/workbench-web-pages';
import styles from './WebPageDialog.module.css';

interface WebPageDialogProps {
	readonly dialog: WorkbenchWebPageDialog;
	/** Answers it once: OK or Leave, or Cancel, which Escape chooses too. */
	readonly onAnswer: (accept: boolean) => void;
	/** What the question about leaving calls the page. */
	readonly page: string;
	/** The site that asks, as the page's place names one; null for a frame without one. */
	readonly site: string | null;
}

/**
 * A page's dialog, as a browser shows one over its tab rather than the system's message box: at the
 * top of the page's place, over its still, which a scrim dims while the page waits. A JavaScript one
 * names the site that asks and says the message as written, a long one scrolling; an alert offers
 * OK, a confirm Cancel and OK. A page that asks before it is left gets the words a close asks with,
 * and Cancel and Leave. It takes the keyboard only when the person was in the page or presses it, on
 * OK, but on Cancel where leaving would lose what they typed; Escape cancels. Only the page waits:
 * the rest of the window goes on.
 */
export function WebPageDialog({
	dialog,
	onAnswer,
	page,
	site,
}: WebPageDialogProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const titleId = React.useId();
	const messageId = React.useId();
	const first = React.useRef<HTMLButtonElement>(null);
	/** Whether this dialog was answered, so a second press sends nothing. */
	const answered = React.useRef(false);
	React.useEffect(() => {
		if (dialog.takesKeyboard) first.current?.focus();
	}, [dialog.takesKeyboard]);
	const answer = (accept: boolean): void => {
		if (answered.current) return;
		answered.current = true;
		onAnswer(accept);
	};
	const leaves = dialog.kind === 'leave';
	let title = intl.formatMessage(webPageMessages.dialogThisPageSays);
	if (leaves) title = intl.formatMessage(webPageMessages.leaveTitle, { count: 1 });
	else if (site !== null) title = intl.formatMessage(webPageMessages.dialogSays, { site });
	const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
		const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
		if (!plain || event.key !== 'Escape' || event.nativeEvent.isComposing) return;
		event.preventDefault();
		event.stopPropagation();
		answer(false);
	};
	// A press on its words or beside it asks for the dialog's keys, not for those of the page behind it,
	// which waits and takes none.
	const onFocus = (event: React.FocusEvent<HTMLDivElement>): void => {
		if (event.target === event.currentTarget) first.current?.focus({ preventScroll: true });
	};
	return (
		<div className={styles['root']} data-slot='web-page-dialog' tabIndex={-1} onFocus={onFocus}>
			<div
				aria-describedby={messageId}
				aria-labelledby={titleId}
				className={styles['dialog']}
				role='alertdialog'
				onKeyDown={onKeyDown}
			>
				<p className={styles['title']} id={titleId}>
					{title}
				</p>
				<p className={styles['message']} id={messageId}>
					{leaves
						? intl.formatMessage(webPageMessages.leaveDescription, { count: 1, pages: page })
						: dialog.message}
				</p>
				<div className={styles['buttons']}>
					{dialog.kind === 'alert' ? null : (
						<Button
							ref={leaves ? first : undefined}
							size='sm'
							variant='outline'
							onClick={() => answer(false)}
						>
							{intl.formatMessage(webPageMessages.dialogCancel)}
						</Button>
					)}
					<Button ref={leaves ? undefined : first} size='sm' onClick={() => answer(true)}>
						{intl.formatMessage(leaves ? webPageMessages.leaveConfirm : webPageMessages.dialogOk)}
					</Button>
				</div>
			</div>
		</div>
	);
}
