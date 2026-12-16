import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { useEffect, useState, type ReactNode } from 'react';

import styles from './MarkdownCopyButton.module.css';

interface MarkdownCopyButtonProps {
	/** The text the button copies, read when it is pressed. */
	readonly text: () => string;
	/**
	 * Whether the button says how a copy went, as a conversation's copy buttons do: a screen reader
	 * hears that it copied, and a copy the clipboard refused says so beside it.
	 */
	readonly saysOutcome: boolean;
}

/**
 * How long the button shows how a copy went: VS Code's two seconds, or a conversation's one and a
 * half.
 */
const SHOWN_MILLISECONDS = 2000;
const SAID_MILLISECONDS = 1500;

/** VS Code's button that copies a code block, which shows a check for a moment once it has. */
export function MarkdownCopyButton({ saysOutcome, text }: MarkdownCopyButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [outcome, setOutcome] = useState<'copied' | 'failed' | null>(null);
	useEffect(() => {
		if (outcome === null) return undefined;
		const timer = setTimeout(
			() => setOutcome(null),
			saysOutcome ? SAID_MILLISECONDS : SHOWN_MILLISECONDS,
		);
		return () => clearTimeout(timer);
	}, [outcome, saysOutcome]);
	const copy = useMemoizedFn(() => {
		void navigator.clipboard.writeText(text()).then(
			() => setOutcome('copied'),
			// A refused clipboard leaves the button as it was, and the code there to select, unless
			// the button says how a copy went.
			() => setOutcome(saysOutcome ? 'failed' : null),
		);
	});
	let said = '';
	if (outcome === 'copied') said = intl.formatMessage(markdownPreviewMessages.copied);
	else if (outcome === 'failed') said = intl.formatMessage(markdownPreviewMessages.copyFailed);
	return (
		<>
			{saysOutcome ? (
				<span
					className={styles['status']}
					data-failed={outcome === 'failed' ? '' : undefined}
					role='status'
				>
					{said}
				</span>
			) : null}
			<Button
				aria-label={intl.formatMessage(markdownPreviewMessages.copyCodeBlock)}
				size='icon-xs'
				variant='ghost'
				onClick={copy}
			>
				<ProductIcon name={outcome === 'copied' ? 'check' : 'copy'} />
			</Button>
		</>
	);
}
