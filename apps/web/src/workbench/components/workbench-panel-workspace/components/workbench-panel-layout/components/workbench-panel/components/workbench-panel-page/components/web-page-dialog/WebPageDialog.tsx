import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchWebPageDialog } from '../../../../../../../../../../types/workbench-web-pages';
import styles from './WebPageDialog.module.css';

interface WebPageDialogProps {
	readonly dialog: WorkbenchWebPageDialog;
	/** Answers it once: OK, or Cancel, which Escape chooses too. */
	readonly onAnswer: (accept: boolean) => void;
	/** The site that asks, as the page's place names one; null for a frame without one. */
	readonly site: string | null;
}

/**
 * A page's JavaScript alert or confirm, as a browser shows one over its tab rather than the system's
 * message box: at the top of the page's place, over its still, which a scrim dims while the page
 * waits. It names the site that asks and says the message as written, a long one scrolling; an alert
 * offers OK, a confirm Cancel and OK. It takes the keyboard, on OK, only when the person was in the
 * page; Escape cancels. Only the page waits: the rest of the window goes on.
 */
export function WebPageDialog({ dialog, onAnswer, site }: WebPageDialogProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const titleId = React.useId();
	const messageId = React.useId();
	const ok = React.useRef<HTMLButtonElement>(null);
	/** Whether this dialog was answered, so a second press sends nothing. */
	const answered = React.useRef(false);
	React.useEffect(() => {
		if (dialog.takesKeyboard) ok.current?.focus();
	}, [dialog.takesKeyboard]);
	const answer = (accept: boolean): void => {
		if (answered.current) return;
		answered.current = true;
		onAnswer(accept);
	};
	const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
		const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
		if (!plain || event.key !== 'Escape' || event.nativeEvent.isComposing) return;
		event.preventDefault();
		event.stopPropagation();
		answer(false);
	};
	return (
		<div className={styles['root']} data-slot='web-page-dialog'>
			<div
				aria-describedby={messageId}
				aria-labelledby={titleId}
				className={styles['dialog']}
				role='alertdialog'
				onKeyDown={onKeyDown}
			>
				<p className={styles['title']} id={titleId}>
					{site === null
						? intl.formatMessage(webPageMessages.dialogThisPageSays)
						: intl.formatMessage(webPageMessages.dialogSays, { site })}
				</p>
				<p className={styles['message']} id={messageId}>
					{dialog.message}
				</p>
				<div className={styles['buttons']}>
					{dialog.kind === 'confirm' ? (
						<Button size='sm' variant='outline' onClick={() => answer(false)}>
							{intl.formatMessage(webPageMessages.dialogCancel)}
						</Button>
					) : null}
					<Button ref={ok} size='sm' onClick={() => answer(true)}>
						{intl.formatMessage(webPageMessages.dialogOk)}
					</Button>
				</div>
			</div>
		</div>
	);
}
