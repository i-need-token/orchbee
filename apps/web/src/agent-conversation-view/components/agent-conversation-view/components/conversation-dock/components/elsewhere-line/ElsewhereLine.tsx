import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	ConversationElsewhere,
	ConversationWay,
} from '../../../../../../agent-conversation-view-ports';
import { BusyIcon } from '../../../busy-icon/BusyIcon';
import { DockLine } from '../dock-line/DockLine';

interface ElsewhereLineProps {
	/** The Agent's name as the product gives it. */
	readonly agent: string;
	/** To a copy of the conversation; null where the Agent makes none. */
	readonly copy: ConversationWay | null;
	readonly elsewhere: ConversationElsewhere;
}

const messages = agentConversationNavigationMessages;

/**
 * That another run of the Agent has the conversation open too, which hears nothing of what the person
 * sends here: the way to that one, and the way on in a copy of the conversation that is only here.
 */
export function ElsewhereLine({ agent, copy, elsewhere }: ElsewhereLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { show } = elsewhere;
	return (
		<DockLine
			actions={
				<>
					{copy === null ? null : (
						<Button
							aria-disabled={copy.held === null ? undefined : true}
							size='xs'
							variant='ghost'
							onClick={() => copy.take()}
						>
							{copy.underWay ? <BusyIcon /> : null}
							{intl.formatMessage(messages.elsewhereCopy)}
						</Button>
					)}
					{show === null ? null : (
						<Button size='xs' variant='secondary' onClick={() => show()}>
							{intl.formatMessage(messages.elsewhereShow)}
						</Button>
					)}
				</>
			}
			icon={<ProductIcon name='tabs' />}
		>
			{intl.formatMessage(show === null ? messages.elsewhereOutside : messages.elsewhereTab, {
				agent,
			})}
		</DockLine>
	);
}
