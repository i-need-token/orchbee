import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import { useEffect, useState, type ReactNode } from 'react';

interface MarkdownCopyButtonProps {
	/** The text the button copies, read when it is pressed. */
	readonly text: () => string;
}

/** How long the button says the code was copied. */
const COPIED_MILLISECONDS = 2000;

/** VS Code's button that copies a code block, which shows a check for a moment once it has. */
export function MarkdownCopyButton({ text }: MarkdownCopyButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [copied, setCopied] = useState(false);
	useEffect(() => {
		if (!copied) return undefined;
		const timer = setTimeout(() => setCopied(false), COPIED_MILLISECONDS);
		return () => clearTimeout(timer);
	}, [copied]);
	const copy = useMemoizedFn(() => {
		void navigator.clipboard.writeText(text()).then(
			() => setCopied(true),
			// A refused clipboard leaves the button as it was, and the code there to select.
			() => undefined,
		);
	});
	return (
		<Button
			aria-label={intl.formatMessage(markdownPreviewMessages.copyCodeBlock)}
			size='icon-xs'
			variant='ghost'
			onClick={copy}
		>
			<ProductIcon name={copied ? 'check' : 'copy'} />
		</Button>
	);
}
