import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { AgentConversationSource } from '../../../../../agent-conversation-model';
import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type {
	ConversationStart,
	ConversationStartChoice,
	ConversationStartFolder,
} from '../../../../agent-conversation-view-ports';
import { agentName } from '../../utils/agentName';
import { fileName } from '../../utils/conversation-format';
import { StartName, type StartNameOption } from './components/start-name/StartName';
import styles from './EmptyConversation.module.css';

interface EmptyConversationProps {
	/** The folder the Agent works in, whole; null where nothing tells it. */
	readonly folder: string | null;
	/** Hands the keys to the input box once something was chosen. */
	readonly onChosen: () => void;
	/** Changes what the Agent starts with; null where nothing can change it. */
	readonly onChoose: ((choice: ConversationStartChoice) => void) | null;
	readonly source: AgentConversationSource;
	/** What an Agent that has not started starts with; null for one that runs. */
	readonly start: ConversationStart | null;
}

const messages = agentConversationComposerMessages;

/**
 * What a conversation with nothing in it yet asks, over its input box: what the Agent is to do in its
 * folder. Before the Agent starts, its name and the folder's change there which Agent it is, among
 * those installed on the machine, and whether it works in a new worktree of the folder, where so.
 */
export function EmptyConversation({
	folder,
	onChoose,
	onChosen,
	source,
	start,
}: EmptyConversationProps): ReactNode {
	const intl = useOrchbeeIntl();
	const mark = (agent: AgentConversationSource): ReactNode => (
		<AgentProviderIcon agents={[agent]} gradientPrefix={`start-${agent}`} />
	);
	const agents: readonly AgentConversationSource[] =
		start === null || start.agents.includes(source)
			? (start?.agents ?? [])
			: [source, ...start.agents];
	const agent = (
		<StartName
			key='agent'
			label={intl.formatMessage(messages.startAgent)}
			mark={mark(source)}
			name={agentName(intl, source)}
			options={agents.map(
				(one): StartNameOption<AgentConversationSource> => ({
					detail: null,
					id: one,
					mark: mark(one),
					name: agentName(intl, one),
				}),
			)}
			tip={null}
			value={source}
			onChoose={onChoose === null ? null : (chosen) => onChoose({ agent: chosen, kind: 'agent' })}
			onChosen={onChosen}
		/>
	);
	const path = start?.workspaceFolder ?? folder;
	if (path === null || path === '') {
		return (
			<div className={styles['root']}>
				<h2 className={styles['title']}>
					{intl.formatMessage(agentConversationNavigationMessages.startTitleNoFolder, { agent })}
				</h2>
			</div>
		);
	}
	const name = fileName(path) || path;
	const newWorktree = intl.formatMessage(messages.startNewWorktree);
	const folders: readonly StartNameOption<ConversationStartFolder>[] = [
		{
			detail: path,
			id: 'workspace',
			mark: null,
			name: intl.formatMessage(messages.startWorkspaceFolder),
		},
		...(start?.worktrees === true
			? [{ detail: null, id: 'new-worktree' as const, mark: null, name: newWorktree }]
			: []),
	];
	return (
		<div className={styles['root']}>
			<h2 className={styles['title']}>
				{intl.formatMessage(agentConversationNavigationMessages.startTitle, {
					agent,
					folder: (
						<StartName
							key='folder'
							label={intl.formatMessage(messages.startFolder)}
							mark={null}
							name={
								start?.folder === 'new-worktree'
									? intl.formatMessage(agentConversationNavigationMessages.startWorktreeOf, {
											folder: name,
										})
									: name
							}
							options={folders}
							tip={path}
							value={start?.folder ?? 'workspace'}
							onChoose={
								onChoose === null ? null : (chosen) => onChoose({ folder: chosen, kind: 'folder' })
							}
							onChosen={onChosen}
						/>
					),
				})}
			</h2>
		</div>
	);
}
