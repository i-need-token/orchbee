import {
	agentConversationNavigationMessages,
	agentObservationMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	Kbd,
	ProductIcon,
	type ProductIconName,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { memo, type MouseEvent, type ReactNode } from 'react';

import type {
	AgentConversation,
	ConversationActivity,
} from '../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import { AgentStateGlyph, type AgentStateLook } from '../../../../../agent-state-glyph';
import {
	conversationShortcutKeys,
	type ConversationShortcutAction,
} from '../../../../agent-conversation-shortcuts';
import type { ConversationTrail } from '../../../../agent-conversation-view-ports';
import { agentName } from '../../utils/agentName';
import { TrailBar } from '../trail-bar/TrailBar';
import styles from './ConversationHeader.module.css';

interface ConversationHeaderProps {
	readonly conversation: AgentConversation;
	/** What the Agent is doing now; null for a record, which tells nothing of it. */
	readonly activity: ConversationActivity | null;
	/** Whether something waits for the person, which says more than what the Agent does meanwhile. */
	readonly waiting: boolean;
	/** For a subagent's conversation, the way back, which stands in place of the title. */
	readonly trail: ConversationTrail | null;
	readonly findOpen: boolean;
	readonly platform: KeyboardShortcutPlatform;
	/** Whether the view shows as on a screen without hover, where no tooltip names an icon. */
	readonly touch: boolean;
	readonly onFind: () => void;
	readonly onPreviousMessage: () => void;
	readonly onNextMessage: () => void;
	readonly openLink: (href: string) => void;
	/** Shows the Agent's terminal; null where the view is not connected to one. */
	readonly switchToTerminal: (() => void) | null;
}

/** How long a title taken from the first message runs before the header cuts it. */
const TITLE_LENGTH = 120;

/** The product's look and words for each state of an Agent, as its sidebar shows them. */
const STATES: Readonly<
	Record<
		ConversationActivity['state'],
		{ readonly look: AgentStateLook; readonly name: MessageDescriptor }
	>
> = {
	disconnected: {
		look: { shape: 'dot', tone: 'neutral' },
		name: agentConversationNavigationMessages.statusDisconnected,
	},
	ended: {
		look: { shape: 'dot', tone: 'neutral' },
		name: agentConversationNavigationMessages.statusEnded,
	},
	idle: { look: { shape: 'ring', tone: 'idle' }, name: agentObservationMessages.statusReady },
	unknown: {
		look: { shape: 'dot', tone: 'neutral' },
		name: agentObservationMessages.statusUnknown,
	},
	waiting: {
		look: { shape: 'hex', tone: 'attention' },
		name: agentObservationMessages.statusNeedsAttention,
	},
	working: {
		look: { shape: 'hex', tone: 'working' },
		name: agentObservationMessages.statusWorking,
	},
};

/** The title the Agent gave the conversation, or else how the person's first message starts. */
function conversationTitle(conversation: AgentConversation): string | null {
	if (conversation.title !== null && conversation.title.trim() !== '') return conversation.title;
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn' || entry.prompt === null) continue;
		const { text } = entry.prompt;
		const words = (text.kind === 'inline' ? text.text : text.preview).trim();
		const line = words.split('\n', 1)[0]?.trim() ?? '';
		if (line !== '') return line.slice(0, TITLE_LENGTH);
	}
	return null;
}

/** One of the header's actions: its icon, its name, its keys where it has any, and what it does. */
interface HeaderAction {
	readonly icon: ProductIconName;
	readonly keys: string | null;
	readonly label: string;
	/** Whether what it shows is open, for an action that opens and closes something; else null. */
	readonly pressed: boolean | null;
	readonly run: () => void;
}

/** An icon button of the header, named by its tooltip, with its keys where it has any. */
function HeaderButton({ action }: { readonly action: HeaderAction }): ReactNode {
	const { icon, keys, label, pressed, run } = action;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						aria-pressed={pressed ?? undefined}
						className={styles['button']}
						size='icon-sm'
						variant='ghost'
						onClick={run}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent>
				{label}
				{keys === null ? null : <Kbd>{keys}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}

/**
 * Above the conversation: its title, or for a subagent's conversation the path to it, with the ways
 * to the person's messages before and after, find, and the Agent's terminal where the view is
 * connected to one; below it the Agent's mark and name, its state as the product shows it, and the
 * pull request it opened. On a screen without hover, where no tooltip would name them, the actions
 * are items of a menu, each with its name.
 */
export const ConversationHeader = memo(function ConversationHeader({
	activity,
	conversation,
	findOpen,
	onFind,
	onNextMessage,
	onPreviousMessage,
	openLink,
	platform,
	switchToTerminal,
	touch,
	trail,
	waiting,
}: ConversationHeaderProps): ReactNode {
	const intl = useOrchbeeIntl();
	const messages = agentConversationNavigationMessages;
	const title = conversationTitle(conversation);
	const keys = (action: ConversationShortcutAction): string | null =>
		conversationShortcutKeys(action, platform);
	const state = activity === null ? null : STATES[waiting ? 'waiting' : activity.state];
	const pullRequest = conversation.pullRequest;
	const followPullRequest = (event: MouseEvent<HTMLAnchorElement>): void => {
		event.preventDefault();
		if (pullRequest !== null) openLink(pullRequest.url);
	};
	const actions: HeaderAction[] = [
		{
			icon: 'arrow-up',
			keys: keys('previous-message'),
			label: intl.formatMessage(messages.previousMessage),
			pressed: null,
			run: onPreviousMessage,
		},
		{
			icon: 'arrow-down',
			keys: keys('next-message'),
			label: intl.formatMessage(messages.nextMessage),
			pressed: null,
			run: onNextMessage,
		},
		{
			icon: 'search',
			keys: keys('find'),
			label: intl.formatMessage(messages.find),
			pressed: findOpen,
			run: onFind,
		},
	];
	if (switchToTerminal !== null) {
		actions.push({
			icon: 'terminal',
			keys: null,
			label: intl.formatMessage(messages.switchToTerminal),
			pressed: null,
			run: switchToTerminal,
		});
	}
	const more = intl.formatMessage(messages.more);
	return (
		<header className={styles['root']}>
			<div className={styles['line']}>
				{trail === null ? (
					<h2 className={styles['title']} dir='auto'>
						{title === null
							? intl.formatMessage(messages.titleNew)
							: withoutDirectionControls(title)}
					</h2>
				) : (
					<div className={styles['trail']}>
						<TrailBar trail={trail} />
					</div>
				)}
				<div className={styles['actions']}>
					{touch ? (
						<DropdownMenu>
							<DropdownMenuTrigger
								render={<Button aria-label={more} size='icon-sm' variant='ghost' />}
							>
								<ProductIcon name='ellipsis' />
							</DropdownMenuTrigger>
							<DropdownMenuContent align='end' aria-label={more}>
								{actions.map((action) => (
									<DropdownMenuItem key={action.icon} onClick={action.run}>
										<ProductIcon name={action.icon} size='menu-leading' />
										{action.label}
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
					) : (
						actions.map((action) => <HeaderButton key={action.icon} action={action} />)
					)}
				</div>
			</div>
			<p className={styles['facts']}>
				<span className={styles['fact']}>
					<span className={styles['mark']}>
						<AgentProviderIcon
							agents={[conversation.source]}
							gradientPrefix='conversation-header'
						/>
					</span>
					{agentName(intl, conversation.source)}
				</span>
				{state === null ? null : (
					<span className={styles['fact']}>
						<AgentStateGlyph alignment='start' status={state.look} />
						{intl.formatMessage(state.name)}
					</span>
				)}
				{pullRequest === null ? null : (
					<a
						className={styles['link']}
						draggable={false}
						href={pullRequest.url}
						onClick={followPullRequest}
					>
						{pullRequest.number === null
							? intl.formatMessage(messages.pullRequestUnnumbered)
							: intl.formatMessage(messages.pullRequest, { number: pullRequest.number })}
					</a>
				)}
			</p>
		</header>
	);
});
