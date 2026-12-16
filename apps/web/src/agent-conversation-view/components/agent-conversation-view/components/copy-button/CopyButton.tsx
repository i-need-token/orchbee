import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { useCopyFeedback } from '../../hooks/useCopyFeedback';
import styles from './CopyButton.module.css';

interface CopyButtonProps {
	/** What it copies, read when it is pressed. */
	readonly text: () => string;
	/** The action its tooltip and accessible name give, such as "Copy command". */
	readonly label: string;
}

/**
 * An icon button that copies, named by its tooltip. A copy that worked turns its icon into a check
 * for a moment; one that did not says so beside it, since a check would not be true.
 */
export function CopyButton({ label, text }: CopyButtonProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { copy, state } = useCopyFeedback();
	let said = '';
	if (state === 'copied') said = intl.formatMessage(agentConversationMessages.copied);
	else if (state === 'failed') said = intl.formatMessage(agentConversationMessages.copyFailed);
	return (
		<span className={styles['root']}>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button
							aria-label={label}
							size='icon-xs'
							variant='ghost'
							onClick={() => copy(text())}
						/>
					}
				>
					<ProductIcon name={state === 'copied' ? 'check' : 'copy'} />
				</TooltipTrigger>
				<TooltipContent>{state === 'copied' ? said : label}</TooltipContent>
			</Tooltip>
			{/* How the last copy went, which a screen reader reads out, and a failure shows. */}
			<span
				className={styles['status']}
				data-failed={state === 'failed' ? '' : undefined}
				role='status'
			>
				{said}
			</span>
		</span>
	);
}
