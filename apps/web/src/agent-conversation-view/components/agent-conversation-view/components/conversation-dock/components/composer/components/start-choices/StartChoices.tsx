import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { ReactNode, RefObject } from 'react';

import type { AgentConversationSource } from '../../../../../../../../../agent-conversation-model';
import { AgentProviderIcon } from '../../../../../../../../../agent-provider-icon';
import type {
	ConversationStart,
	ConversationStartChoice,
	ConversationStartFolder,
} from '../../../../../../../../agent-conversation-view-ports';
import { agentName } from '../../../../../../utils/agentName';
import { useMenuFocus } from '../../hooks/useMenuFocus';
import styles from './StartChoices.module.css';

interface StartChoicesProps {
	readonly start: ConversationStart;
	/** Changes what the Agent starts with; null where nothing can change it. */
	readonly onChoose: ((choice: ConversationStartChoice) => void) | null;
	/** Where the keys go once one is chosen, as the person goes on writing the message. */
	readonly focusAfter: RefObject<HTMLElement | null>;
}

const messages = agentConversationComposerMessages;
const FOLDERS: readonly ConversationStartFolder[] = ['workspace', 'new-worktree'];

/** The last part of a path, which names the folder. */
function folderName(path: string): string {
	return path.replaceAll('\\', '/').replace(/\/+$/u, '').split('/').at(-1) ?? path;
}

/** A menu button in the input box's row of controls, its name on hover, its value on it. */
function ChoiceTrigger({
	children,
	disabled,
	label,
}: {
	readonly children: ReactNode;
	readonly disabled: boolean;
	readonly label: string;
}): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<DropdownMenuTrigger
						render={
							<button
								aria-label={label}
								className={styles['trigger']}
								disabled={disabled}
								type='button'
							/>
						}
					/>
				}
			>
				{children}
				<ProductIcon name='chevron-down' size='disclosure' />
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

/**
 * What a conversation whose Agent has not started starts it with, ahead of its model and mode in the
 * input box's row of controls: the folder, the workspace's own or a new worktree of it, and the Agent,
 * among those installed on the machine. Neither changes once the first message went.
 */
export function StartChoices({ focusAfter, onChoose, start }: StartChoicesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const focus = useMenuFocus(focusAfter);
	const held = onChoose === null || start.progress !== null;
	const folderLabel = intl.formatMessage(messages.startFolder);
	const agentLabel = intl.formatMessage(messages.startAgent);
	const workspace = folderName(start.workspaceFolder);
	const folderShown = (folder: ConversationStartFolder): string =>
		folder === 'workspace' ? workspace : intl.formatMessage(messages.startNewWorktree);
	const folders = start.worktrees ? FOLDERS : FOLDERS.filter((folder) => folder === 'workspace');
	const agents: readonly AgentConversationSource[] = start.agents.includes(start.agent)
		? start.agents
		: [start.agent, ...start.agents];
	return (
		<>
			<DropdownMenu onOpenChange={focus.onOpenChange}>
				<ChoiceTrigger disabled={held} label={folderLabel}>
					<ProductIcon name='folder' size='menu-leading' />
					<span className={styles['value']}>{folderShown(start.folder)}</span>
				</ChoiceTrigger>
				<DropdownMenuContent aria-label={folderLabel} finalFocus={focus.finalFocus} side='top'>
					<DropdownMenuRadioGroup
						value={start.folder}
						onValueChange={(folder: ConversationStartFolder) =>
							onChoose?.({ folder, kind: 'folder' })
						}
					>
						{folders.map((folder) => (
							<DropdownMenuRadioItem key={folder} closeOnClick value={folder}>
								<span className={styles['option']}>
									<span>
										{folder === 'workspace'
											? intl.formatMessage(messages.startWorkspaceFolder)
											: folderShown(folder)}
									</span>
									{folder === 'workspace' ? (
										<span className={styles['description']}>{start.workspaceFolder}</span>
									) : null}
								</span>
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>
			<DropdownMenu onOpenChange={focus.onOpenChange}>
				<ChoiceTrigger disabled={held} label={agentLabel}>
					<span className={styles['mark']}>
						<AgentProviderIcon agents={[start.agent]} gradientPrefix='start-choice' />
					</span>
					<span className={styles['value']}>{agentName(intl, start.agent)}</span>
				</ChoiceTrigger>
				<DropdownMenuContent aria-label={agentLabel} finalFocus={focus.finalFocus} side='top'>
					<DropdownMenuRadioGroup
						value={start.agent}
						onValueChange={(agent: AgentConversationSource) => onChoose?.({ agent, kind: 'agent' })}
					>
						{agents.map((agent) => (
							<DropdownMenuRadioItem key={agent} closeOnClick value={agent}>
								<span className={styles['mark']}>
									<AgentProviderIcon agents={[agent]} gradientPrefix={`start-${agent}`} />
								</span>
								{agentName(intl, agent)}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>
		</>
	);
}
