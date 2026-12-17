import {
	agentConversationNavigationMessages,
	agentObservationMessages,
	useOrchbeeIntl,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuShortcut,
	DropdownMenuTrigger,
	Kbd,
	ProductIcon,
	type ProductIconName,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { Fragment, memo, type MouseEvent, type ReactNode } from 'react';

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
import type { ConversationSwitches } from '../../types/conversation-switches';
import { agentName } from '../../utils/agentName';
import { BusyIcon } from '../busy-icon/BusyIcon';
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
	readonly switches: ConversationSwitches;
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
	/** Whether it is under way. */
	readonly busy: boolean;
	/** Why the person cannot do it now; null where they can. */
	readonly held: string | null;
	readonly icon: ProductIconName;
	readonly keys: string | null;
	readonly label: string;
	/** Whether what it shows is open, for an action that opens and closes something; else null. */
	readonly pressed: boolean | null;
	readonly run: () => void;
}

/** What an action is called, with why it cannot be done now. */
function spokenLabel(intl: IntlShape, { held, label }: HeaderAction): string {
	return held === null
		? label
		: intl.formatMessage(agentConversationNavigationMessages.actionHeld, {
				action: label,
				reason: held,
			});
}

/**
 * An icon button of the header, named by its tooltip, with its keys where it has any. One that cannot
 * be used now keeps its place, greyed, and its name says why.
 */
function HeaderButton({ action }: { readonly action: HeaderAction }): ReactNode {
	const intl = useOrchbeeIntl();
	const { busy, held, icon, keys, pressed, run } = action;
	const label = spokenLabel(intl, action);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-disabled={held === null ? undefined : true}
						aria-label={label}
						aria-pressed={pressed ?? undefined}
						className={styles['button']}
						size='icon-sm'
						variant='ghost'
						onClick={held === null ? run : undefined}
					/>
				}
			>
				{busy ? <BusyIcon /> : <ProductIcon name={icon} />}
			</TooltipTrigger>
			<TooltipContent>
				{label}
				{keys === null ? null : <Kbd>{keys}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}

/**
 * The header's actions in a menu, each with its name. Why some cannot be used now stands once under
 * the last of those it holds for.
 */
function HeaderMenu({
	actions,
	showKeys,
}: {
	readonly actions: readonly HeaderAction[];
	/** Whether the device has the keys to show. */
	readonly showKeys: boolean;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const more = intl.formatMessage(agentConversationNavigationMessages.more);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger render={<Button aria-label={more} size='icon-sm' variant='ghost' />}>
				<ProductIcon name='ellipsis' />
			</DropdownMenuTrigger>
			<DropdownMenuContent align='end' aria-label={more}>
				{actions.map((action, index) => {
					const { busy, held, icon, keys, label, run } = action;
					return (
						<Fragment key={icon}>
							<DropdownMenuItem
								aria-label={spokenLabel(intl, action)}
								disabled={held !== null}
								onClick={run}
							>
								{busy ? <BusyIcon /> : <ProductIcon name={icon} size='menu-leading' />}
								{label}
								{keys === null || !showKeys ? null : (
									<DropdownMenuShortcut>{keys}</DropdownMenuShortcut>
								)}
							</DropdownMenuItem>
							{held === null || actions[index + 1]?.held === held ? null : (
								<p className={styles['held']}>{held}</p>
							)}
						</Fragment>
					);
				})}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/**
 * Above the conversation: its title, or for a subagent's conversation the path to it, with the ways
 * to another conversation of the Agent's where the view can take them, to the person's messages
 * before and after, find, and the Agent's terminal where the view is connected to one; below it the
 * Agent's mark and name, its state as the product shows it, and the pull request it opened. In a
 * narrow view, which leaves the title no room beside them, and on a screen without hover, where no
 * tooltip would name them, the actions are items of a menu, each with its name.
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
	switches,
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
	const actions: HeaderAction[] = [];
	const { earlier, fresh } = switches;
	if (fresh !== null) {
		actions.push({
			busy: fresh.underWay,
			held: fresh.held,
			icon: 'add',
			keys: null,
			label: intl.formatMessage(messages.newConversation),
			pressed: null,
			run: () => fresh.take(),
		});
	}
	if (earlier !== null) {
		actions.push({
			busy: earlier.underWay,
			held: earlier.held,
			icon: 'history',
			keys: null,
			label: intl.formatMessage(messages.earlierConversation),
			pressed: null,
			run: () => earlier.take(),
		});
	}
	actions.push(
		{
			busy: false,
			held: null,
			icon: 'arrow-up',
			keys: keys('previous-message'),
			label: intl.formatMessage(messages.previousMessage),
			pressed: null,
			run: onPreviousMessage,
		},
		{
			busy: false,
			held: null,
			icon: 'arrow-down',
			keys: keys('next-message'),
			label: intl.formatMessage(messages.nextMessage),
			pressed: null,
			run: onNextMessage,
		},
		{
			busy: false,
			held: null,
			icon: 'search',
			keys: keys('find'),
			label: intl.formatMessage(messages.find),
			pressed: findOpen,
			run: onFind,
		},
	);
	if (switchToTerminal !== null) {
		actions.push({
			busy: false,
			held: null,
			icon: 'terminal',
			keys: null,
			label: intl.formatMessage(messages.switchToTerminal),
			pressed: null,
			run: switchToTerminal,
		});
	}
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
				{touch ? null : (
					<div className={styles['actions']}>
						{actions.map((action) => (
							<HeaderButton key={action.icon} action={action} />
						))}
					</div>
				)}
				<div className={styles['menu']} data-always={touch ? '' : undefined}>
					<HeaderMenu actions={actions} showKeys={!touch} />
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
