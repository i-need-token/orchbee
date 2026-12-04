import { sessionSwitcherMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { joinClassNames } from '../../joinClassNames';
import { Codicon } from '../codicon/Codicon';
import { StateGlyph } from '../state-glyph/StateGlyph';
import type { TuiSidebarWorkspace } from '../tui-sidebar/TuiSidebar';
import { AgentMark } from './components/agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from './components/agent-mark/agent-mark-drawings';
import styles from './DesktopSidebar.module.css';

type DesktopSidebarAgent = TuiSidebarWorkspace['agents'][number];

/**
 * The sidebar of the desktop application: the sidebar button and the Session switcher after it,
 * New workspace, one Project with its Workspaces and their Agents, and the Settings gear alone in
 * the footer, as a release build shows it while no update is offered and the pointer is elsewhere:
 * an open Project shows no chevron, and each Workspace leads with its folder, open while its Agents
 * show, one level above them. As the product starts a Workspace, it is folded while it has one
 * Agent, and its row stands for that Agent: the branch follows the name in quieter text, and the
 * second line gives the Agent's state glyph, title and product name. It opens once a second Agent
 * shows. An Agent row ends with its product's mark, or names the product where it has none; while
 * its title only names its product, it names the product once. Every state glyph takes the
 * product's 12 px. The switcher names the default Session; it and the New workspace label are
 * product chrome and follow the page language. It is a DesktopWindow's `sidebar`.
 */
export function DesktopSidebar({
	project,
	workspaces,
}: {
	project: string;
	workspaces: readonly TuiSidebarWorkspace[];
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['sidebar']}>
			<div className={styles['top']}>
				<span className={styles['iconButton']}>
					<Codicon name='layout-sidebar-left' />
				</span>
				<span className={styles['sessionSwitcher']}>
					{t(sessionSwitcherMessages.defaultLabel)}
					<span className={styles['sessionDisclosure']}>
						<Codicon name='chevron-down' size='disclosure' />
					</span>
				</span>
			</div>
			<div className={styles['newWorkspace']}>
				<span className={styles['itemIcon']}>
					<Codicon name='add' />
				</span>
				<span className={styles['label']}>{t(workbenchMessages.sidebarNewWorkspace)}</span>
			</div>
			<div className={styles['tree']}>
				<div className={styles['project']}>
					<span className={styles['projectName']}>{project}</span>
				</div>
				<div className={styles['list']}>
					{workspaces.map((workspace) => (
						<WorkspaceRows key={workspace.name} workspace={workspace} />
					))}
				</div>
			</div>
			<div className={styles['footer']}>
				<span className={styles['iconButton']}>
					<Codicon name='settings-gear' />
				</span>
			</div>
		</div>
	);
}

function WorkspaceRows({ workspace }: { workspace: TuiSidebarWorkspace }): ReactElement {
	const { ahead = 0, behind = 0 } = workspace;
	// Folded, the Workspace row stands for its first Agent, and its end repeats that Agent's unread
	// dot. It opens while a second Agent shows, so a scene that shows that Agent later opens the
	// Workspace by the same key.
	const [main, second] = workspace.agents;
	const open = second !== undefined && second.shown !== false;
	return (
		<div
			className={styles['workspace']}
			data-open={open ? '' : undefined}
			data-scene-open={second?.bind?.shown}
		>
			<div className={workspace.selected ? styles['selectedRow'] : styles['row']}>
				<span className={styles['line1']}>
					<span className={joinClassNames(styles['folder'], styles['foldedOnly'])}>
						<Codicon name='folder' />
					</span>
					{second === undefined ? null : (
						<span className={joinClassNames(styles['folder'], styles['openOnly'])}>
							<Codicon name='folder-opened' />
						</span>
					)}
					<span className={styles['name']}>{workspace.name}</span>
					{main === undefined ? null : (
						<span className={joinClassNames(styles['nameLocation'], styles['foldedOnly'])}>
							{workspace.branch}
						</span>
					)}
				</span>
				{main === undefined || second !== undefined ? (
					<span
						className={joinClassNames(styles['line2'], main !== undefined && styles['openOnly'])}
					>
						<span className={styles['lineText']}>{workspace.branch}</span>
					</span>
				) : null}
				{main === undefined ? null : <MainAgentLine agent={main} />}
				{ahead > 0 || behind > 0 || main !== undefined ? (
					<span className={styles['endInfo']}>
						{ahead > 0 ? <span className={styles['ahead']}>↑{ahead}</span> : null}
						{behind > 0 ? <span className={styles['behind']}>↓{behind}</span> : null}
						{main === undefined ? null : (
							<span
								className={joinClassNames(styles['dot'], styles['foldedOnly'])}
								hidden={!main.unread}
								data-scene-show={main.bind?.unread}
							/>
						)}
					</span>
				) : null}
			</div>
			{second === undefined ? null : (
				<div className={joinClassNames(styles['agents'], styles['openOnly'])}>
					{workspace.agents.map((agent) => (
						<AgentRow key={`${agent.provider} ${agent.title}`} agent={agent} />
					))}
				</div>
			)}
		</div>
	);
}

/** The second line of a folded Workspace: its first Agent's state glyph, its title, and its
 * product's name in quieter text. */
function MainAgentLine({ agent }: { agent: DesktopSidebarAgent }): ReactElement {
	return (
		<span className={joinClassNames(styles['mainAgent'], styles['foldedOnly'])}>
			<StateGlyph state={agent.state} bind={agent.bind?.state} host='desktop' />
			<span className={styles['mainTitle']} data-scene-text={agent.bind?.title}>
				{agent.title}
			</span>
			<span
				className={styles['mainProvider']}
				hidden={agent.titled === false}
				data-scene-show={agent.bind?.titled}
			>
				{agent.provider}
			</span>
		</span>
	);
}

function AgentRow({ agent }: { agent: DesktopSidebarAgent }): ReactElement {
	const mark = AGENT_MARK_DRAWINGS.get(agent.provider);
	const titled = agent.titled !== false;
	return (
		<div
			className={styles['agent']}
			hidden={agent.shown === false}
			data-scene-show={agent.bind?.shown}
		>
			<span className={styles['glyph']}>
				<StateGlyph state={agent.state} bind={agent.bind?.state} host='desktop' />
			</span>
			<span className={styles['text']}>
				<span className={styles['title']} data-scene-text={agent.bind?.title}>
					{agent.title}
				</span>
				{mark === undefined ? (
					<span
						className={styles['provider']}
						hidden={!titled}
						data-scene-show={agent.bind?.titled}
					>
						{agent.provider}
					</span>
				) : null}
			</span>
			<span className={styles['end']}>
				<span
					className={styles['unread']}
					hidden={!agent.unread}
					data-scene-show={agent.bind?.unread}
				>
					<span className={styles['dot']} />
				</span>
				{mark === undefined ? null : (
					<AgentMark drawing={mark} shown={titled} bind={agent.bind?.titled} />
				)}
			</span>
		</div>
	);
}
