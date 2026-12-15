import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { useCopyFeedback } from '../../hooks/useCopyFeedback';

interface CopyButtonProps {
	/** What it copies, read when it is pressed. */
	readonly text: () => string;
	/** Its accessible name where "Copy" alone does not say what it copies. */
	readonly label?: string;
}

const LABELS = {
	copied: agentConversationMessages.copied,
	failed: agentConversationMessages.copyFailed,
	idle: agentConversationMessages.copy,
} as const;

/** A small button that copies, and says for a moment whether it did. */
export function CopyButton({ label, text }: CopyButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { copy, state } = useCopyFeedback();
	return (
		<Button
			aria-label={state === 'idle' ? label : undefined}
			size='xs'
			variant='ghost'
			onClick={() => copy(text())}
		>
			{intl.formatMessage(LABELS[state])}
		</Button>
	);
}
