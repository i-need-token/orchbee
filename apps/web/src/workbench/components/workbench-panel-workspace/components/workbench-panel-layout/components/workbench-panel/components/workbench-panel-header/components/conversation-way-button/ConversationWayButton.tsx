import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	type ProductIconName,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { ConversationWay } from '../../../../../../../../../../../agent-conversation-view';
import { ConversationBusyIcon } from '../../../conversation-busy-icon/ConversationBusyIcon';
import styles from './ConversationWayButton.module.css';

interface ConversationWayButtonProps {
	readonly icon: ProductIconName;
	/** What the way does, which its tooltip and accessible name say. */
	readonly label: string;
	/** For a way that opens a list at a button, the button it is open at; null while it is closed. */
	readonly openAt?: Element | null | undefined;
	readonly way: Pick<ConversationWay, 'held' | 'underWay'>;
	/** Takes the way from the button that was pressed. */
	readonly onPress: (button: HTMLElement) => void;
}

/**
 * A way to another conversation of the Agent's among the header's actions, named by its tooltip.
 * While the Agent takes it, its icon turns into the spinner; one that cannot be taken now keeps its
 * place, greyed, and its name says why. One whose list is open at it stays lit, without its tooltip.
 */
export function ConversationWayButton({
	icon,
	label,
	openAt,
	way,
	onPress,
}: ConversationWayButtonProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [button, setButton] = React.useState<HTMLElement | null>(null);
	const lists = openAt !== undefined;
	const open = lists && openAt !== null && openAt === button;
	const { held, underWay } = way;
	const name =
		held === null
			? label
			: intl.formatMessage(agentConversationNavigationMessages.actionHeld, {
					action: label,
					reason: held,
				});
	return (
		<Tooltip disabled={open}>
			<TooltipTrigger
				render={
					<Button
						ref={setButton}
						aria-disabled={held === null ? undefined : true}
						aria-expanded={lists ? open : undefined}
						aria-haspopup={lists ? 'dialog' : undefined}
						aria-label={name}
						className={styles['root']}
						size='icon-xs'
						variant='ghost'
						onClick={held === null ? (event) => onPress(event.currentTarget) : undefined}
					/>
				}
			>
				{underWay ? <ConversationBusyIcon /> : <ProductIcon name={icon} />}
			</TooltipTrigger>
			<TooltipContent side='bottom'>{name}</TooltipContent>
		</Tooltip>
	);
}
