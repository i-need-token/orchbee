import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ContextMenu,
	ContextMenuTrigger,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../../../../../../../agent-provider-icon';
import { AgentStateGlyph } from '../../../../../../../../../../../agent-state-glyph';
import type { WorkbenchAgentPanelView } from '../../../../../../../../../../../workbench-layout-storage';
import { WORKBENCH_ACTION_IDS } from '../../../../../../../../../../actions/workbench-action-ids';
import { workbenchUnreportedAgent } from '../../../../../../../../../../utils/workbench-unreported-agent';
import { WorkbenchActionContextMenuContent } from '../../../../../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchMachineMarkText } from '../../../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { PanelConversationHeading } from '../../../../../../../../model/PanelConversationHeading';
import {
	getTerminalDisplayTitle,
	type TerminalPresentation,
} from '../../../../../../../../model/panel-workspace-state';
import { useCompactViewSwitch } from '../../../../hooks/useCompactViewSwitch';
import { useHeaderMenuFocus } from '../../../../hooks/useHeaderMenuFocus';
import { useMainViews } from '../../../../hooks/useMainViews';
import { useShownHeading } from '../../../../hooks/useShownHeading';
import { conversationMenuEntries } from '../../../../utils/conversationMenuEntries';
import { terminalConversationTitle } from '../../../../utils/terminalConversationTitle';
import { AgentViewSwitch } from '../../../agent-view-switch/AgentViewSwitch';
import { ConversationWays } from '../../../conversation-ways/ConversationWays';
import { PanelMainViews } from '../../../panel-main-views/PanelMainViews';
import styles from './DrawerChildTerminal.module.css';

interface DrawerChildTerminalProps extends Omit<
	React.ComponentProps<typeof PanelMainViews>,
	'heading' | 'start' | 'terminal' | 'views'
> {
	readonly child: TerminalPresentation;
	/** Collapses the drawer, which leaves the child running. */
	readonly collapse: () => void;
	/** Whether the drawer shows this child, also while it slides down from it. */
	readonly shown: boolean;
}

/**
 * One child terminal in its Panel's drawer. Its header reads as a Panel's: it leads with the child's
 * Agent, by its state once the Session reports it, or the terminal icon without one, and the child's
 * name, then the machine it runs on where that differs from the main terminal's, and ends in
 * Collapse. A child whose Agent's conversation the Session reads has the Conversation | Terminal
 * switch there too, and while the conversation shows the ways to another one; that shows in the
 * child's place as it does in the main terminal's. A right-click on the header opens the child's
 * Sidebar row menu, after the conversation's own rows. A child the drawer does not show keeps its
 * terminal attached, but no conversation open.
 */
export function DrawerChildTerminal({
	autoFocus,
	child,
	collapse,
	displayed,
	focusRequest,
	layer,
	layoutSettled,
	panelId,
	renderTerminal,
	shown,
	view,
}: DrawerChildTerminalProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const iconPrefix = React.useId().replaceAll(':', '');
	const conversations = view.agentConversations;
	const views = useMainViews(conversations, child);
	const { agent, surface } = views;
	const agentView: WorkbenchAgentPanelView =
		views.view === 'terminal' ? 'terminal' : 'conversation';
	const [conversation] = React.useState(() => new PanelConversationHeading());
	const heading = useShownHeading(surface === 'conversation' ? conversation : undefined);
	// A press on either side gives the keys to what shows then.
	const showAgentView = useMemoizedFn((next: WorkbenchAgentPanelView) => {
		if (next !== agentView) conversations?.views.set(child.presentationId, next);
		view.requestTerminalFocus();
	});
	const headerRef = React.useRef<HTMLDivElement>(null);
	const compactSwitch = useCompactViewSwitch(headerRef, agent !== undefined);
	const menuFocus = useHeaderMenuFocus(headerRef, conversation);
	const terminalEntries = view.terminalMenuEntries(panelId, child.presentationId);
	const menuEntries =
		heading === null
			? terminalEntries
			: [
					...conversationMenuEntries({
						foldedWays: null,
						heading,
						intl,
						leavesKeys: menuFocus.leavesKeys,
					}),
					...terminalEntries,
				];
	const agentStatus = view.presentationAgentStatuses.get(child.presentationId);
	const unreportedAgent = workbenchUnreportedAgent(
		child,
		conversations?.starts?.starts,
		conversations?.views,
	);
	let glyph: React.ReactNode;
	if (agentStatus !== undefined) {
		glyph = (
			<span aria-label={agentStatus.status} className={styles['agentGlyph']} role='img'>
				<AgentStateGlyph status={agentStatus} />
			</span>
		);
	} else if (unreportedAgent !== null) {
		glyph = (
			<span className={styles['agentGlyph']}>
				<AgentProviderIcon agents={[unreportedAgent]} gradientPrefix={iconPrefix} />
			</span>
		);
	} else {
		glyph = (
			<span className={styles['kindIcon']}>
				<ProductIcon name='terminal' />
			</span>
		);
	}
	const trail = heading?.trail ?? null;
	const conversationTitle = terminalConversationTitle(child, heading);
	const machine = view.machineMarks?.terminals[child.presentationId];
	const collapseShortcut = view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.toggleChildTerminal);
	const focused = view.activeTab?.focusedPanelId === panelId;
	const header = (
		<>
			<div className={styles['titleGroup']}>
				{glyph}
				{trail === null ? (
					// A conversation's title is in the person's own words, which may run either way.
					<div className={styles['title']} dir={conversationTitle === null ? undefined : 'auto'}>
						{conversationTitle ?? getTerminalDisplayTitle(child)}
					</div>
				) : (
					<div className={styles['trail']}>{trail}</div>
				)}
				{machine === undefined ? null : <WorkbenchMachineMarkText besideGlyph mark={machine} />}
			</div>
			<div className={styles['actions']}>
				<ConversationWays heading={heading} />
				{agent === undefined ? null : (
					<AgentViewSwitch compact={compactSwitch} shown={agentView} onShow={showAgentView} />
				)}
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={view.messages.collapseChildTerminal}
								className={styles['mutedAction']}
								size='icon-xs'
								variant='ghost'
								onClick={collapse}
							/>
						}
					>
						<ProductIcon name='chevron-down' />
					</TooltipTrigger>
					<TooltipContent side='bottom'>
						{view.messages.collapseChildTerminal}
						{collapseShortcut === undefined ? null : <Kbd>{collapseShortcut}</Kbd>}
					</TooltipContent>
				</Tooltip>
			</div>
		</>
	);
	return (
		<div
			className={styles['root']}
			data-shown={shown || undefined}
			data-slot='workbench-child-terminal'
			data-surface={surface}
		>
			{menuEntries.length === 0 ? (
				<div className={styles['header']} data-focused={focused || undefined} ref={headerRef}>
					{header}
				</div>
			) : (
				<ContextMenu>
					<ContextMenuTrigger
						render={
							<div
								className={styles['header']}
								data-focused={focused || undefined}
								ref={headerRef}
							/>
						}
					>
						{header}
					</ContextMenuTrigger>
					<WorkbenchActionContextMenuContent
						entries={menuEntries}
						finalFocus={heading === null ? undefined : menuFocus.finalFocus}
					/>
				</ContextMenu>
			)}
			<div className={styles['body']}>
				{shown || surface === 'terminal' ? (
					<PanelMainViews
						autoFocus={autoFocus}
						displayed={displayed}
						focusRequest={focusRequest}
						heading={conversation}
						layer={layer}
						layoutSettled={layoutSettled}
						panelId={panelId}
						renderTerminal={renderTerminal}
						terminal={child}
						view={view}
						views={views}
					/>
				) : null}
			</div>
		</div>
	);
}
