import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationTrail } from '../../../../agent-conversation-view-ports';
import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import { SUBAGENT_LOOKS } from '../../utils/subagent-look';
import { SubagentState } from '../subagent-state/SubagentState';
import styles from './TrailBar.module.css';

interface TrailBarProps {
	readonly trail: ConversationTrail;
}

/**
 * For a subagent's conversation, the way back where its title would stand: the main conversation, any
 * subagent between, then this one, whose part lists the subagents started with it to switch to.
 */
export function TrailBar({ trail }: TrailBarProps): ReactNode {
	const intl = useOrchbeeIntl();
	const nameOf = (name: string | null): string =>
		name === null || name === ''
			? intl.formatMessage(agentConversationMessages.subagentUntitled)
			: withoutDirectionControls(name);
	const name = nameOf(trail.name);
	return (
		<nav
			aria-label={intl.formatMessage(agentConversationMessages.trailLabel)}
			className={styles['root']}
		>
			<ol className={styles['path']}>
				{trail.ancestors.map((ancestor, index) => (
					// The path's parts keep their order, from the main conversation in.
					<li key={index} className={styles['part']}>
						<button className={styles['back']} type='button' onClick={ancestor.back}>
							<span className={styles['name']}>
								{index === 0
									? intl.formatMessage(agentConversationMessages.trailMain)
									: nameOf(ancestor.name)}
							</span>
						</button>
						<ProductIcon name='chevron-right' size='disclosure' />
					</li>
				))}
				<li className={styles['part']}>
					{trail.siblings.length > 1 ? (
						<DropdownMenu>
							<DropdownMenuTrigger className={styles['current']} render={<button type='button' />}>
								<span className={styles['name']}>{name}</span>
								<ProductIcon name='chevron-down' size='disclosure' />
							</DropdownMenuTrigger>
							<DropdownMenuContent
								align='start'
								aria-label={intl.formatMessage(agentConversationMessages.trailSiblings)}
							>
								<DropdownMenuRadioGroup
									value={trail.stepId}
									onValueChange={(value) => {
										const sibling = trail.siblings.find((one) => one.stepId === value);
										if (sibling !== undefined && sibling.stepId !== trail.stepId) {
											trail.switchTo(sibling);
										}
									}}
								>
									{trail.siblings.map((sibling) => (
										<DropdownMenuRadioItem
											key={sibling.stepId}
											disabled={sibling.link === null}
											value={sibling.stepId}
										>
											<AgentStateGlyph status={SUBAGENT_LOOKS[sibling.state]} />
											<span className={styles['sibling']}>{nameOf(sibling.name)}</span>
											<SubagentState state={sibling.state} />
										</DropdownMenuRadioItem>
									))}
								</DropdownMenuRadioGroup>
							</DropdownMenuContent>
						</DropdownMenu>
					) : (
						<span aria-current='page' className={styles['current']}>
							<span className={styles['name']}>{name}</span>
						</span>
					)}
				</li>
			</ol>
		</nav>
	);
}
