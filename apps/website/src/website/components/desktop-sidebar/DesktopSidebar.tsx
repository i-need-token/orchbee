import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { joinClassNames } from '../../joinClassNames';
import { Codicon } from '../codicon/Codicon';
import { DesktopSidebarControls } from '../desktop-sidebar-controls/DesktopSidebarControls';
import { MachineMark, type Machine } from '../machine-mark/MachineMark';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import type { TuiSidebarWorkspace } from '../tui-sidebar/TuiSidebar';
import { AgentMark } from './components/agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from './components/agent-mark/agent-mark-drawings';
import styles from './DesktopSidebar.module.css';

type TuiSidebarAgent = TuiSidebarWorkspace['agents'][number];

/** A sub-Agent's row: its state, title and product, its unread dot, and whether it is the current
 * row. */
export interface DesktopSidebarSubAgent {
	readonly title: string;
	readonly provider: string;
	readonly state: AgentState;
	readonly unread: boolean;
	readonly current?: boolean;
}

/** An Agent as both sidebars list it, which the desktop sidebar may draw as the current row, with
 * the sub-Agents it started: folded under a line of their states, or `unfolded`, each on a row of
 * its own one level deeper. */
interface DesktopSidebarAgent extends TuiSidebarAgent {
	readonly current?: boolean;
	readonly subAgents?: readonly DesktopSidebarSubAgent[];
	readonly unfolded?: boolean;
}

/** A Workspace as both sidebars list it, with the machine it runs on, whose mark the desktop
 * sidebar writes after its name. */
export interface DesktopSidebarWorkspace extends Omit<TuiSidebarWorkspace, 'agents'> {
	readonly machine?: Machine;
	readonly agents: readonly DesktopSidebarAgent[];
}

// A folded row's sub-Agents stand most urgent first, as the product ranks them: waiting for the
// person, failed, done, working, then idle, each state in the order the sub-Agents started.
const URGENCY: Readonly<Record<AgentState, number>> = {
	attention: 0,
	failed: 1,
	done: 2,
	working: 3,
	idle: 4,
};

/**
 * The sidebar of the desktop application: the sidebar button and the Session switcher after it,
 * New workspace, one Project with its Workspaces and their Agents, and the Settings gear alone in
 * the footer, as a release build shows it while no update is offered and the pointer is elsewhere:
 * an open Project shows no chevron, and each Workspace leads with its folder, open while its Agents
 * show, one level above them. As the product starts a Workspace, it is folded while it has one
 * Agent, and its row stands for that Agent: the branch follows the name in quieter text, and the
 * second line gives the Agent's state glyph, title and product mark. It opens once a second Agent
 * shows. An Agent row ends with its product's mark, or names the product where it has none; while
 * its title only names its product, it names the product once. An Agent with sub-Agents lists their
 * states on a line under its row while folded, and unfolded, their rows one level deeper. The
 * current row takes the current fill, which its selected Workspace then leaves to it. A Workspace
 * with a `machine` writes its mark after its name, and its branch where it is folded. Every state
 * glyph takes the product's 12 px. The New workspace label is product chrome and follows the page
 * language. It is a DesktopWindow's `sidebar`.
 */
export function DesktopSidebar({
	project,
	workspaces,
}: {
	project: string;
	workspaces: readonly DesktopSidebarWorkspace[];
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['sidebar']}>
			<div className={styles['top']}>
				<DesktopSidebarControls />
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
						// Workspaces of one name on two machines are two Workspaces.
						<WorkspaceRows
							key={`${workspace.name} ${workspace.machine?.name ?? ''}`}
							workspace={workspace}
						/>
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

function WorkspaceRows({ workspace }: { workspace: DesktopSidebarWorkspace }): ReactElement {
	const { ahead = 0, behind = 0 } = workspace;
	// Folded, the Workspace row stands for its first Agent, and its end repeats that Agent's unread
	// dot. It opens while a second Agent shows, so a scene that shows that Agent later opens the
	// Workspace by the same key.
	const [main, second] = workspace.agents;
	const open = second !== undefined && second.shown !== false;
	// Open, a current row among its rows takes the current fill from the selected Workspace.
	const currentBelow =
		open &&
		workspace.agents.some(
			(agent) =>
				agent.current === true ||
				(agent.unfolded === true && agent.subAgents?.some((sub) => sub.current === true) === true),
		);
	return (
		<div
			className={styles['workspace']}
			data-open={open ? '' : undefined}
			data-scene-open={second?.bind?.shown}
		>
			<div
				className={workspace.selected ? styles['selectedRow'] : styles['row']}
				data-current-below={currentBelow ? '' : undefined}
			>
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
					{workspace.machine === undefined ? null : (
						<MachineMark machine={workspace.machine} besideGlyph />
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
					{workspace.agents.flatMap((agent) => [
						<AgentRow key={`${agent.provider} ${agent.title}`} agent={agent} />,
						...(agent.unfolded === true && agent.subAgents !== undefined
							? agent.subAgents.map((sub) => (
									<AgentRow key={`${sub.provider} ${sub.title}`} agent={sub} level='sub-agent' />
								))
							: []),
					])}
				</div>
			)}
		</div>
	);
}

/** The second line of a folded Workspace: its first Agent's state glyph, its title, and its
 * product's mark at the line's text size, or the product's name in quieter text where it has none. */
function MainAgentLine({ agent }: { agent: DesktopSidebarAgent }): ReactElement {
	const mark = AGENT_MARK_DRAWINGS.get(agent.provider);
	const titled = agent.titled !== false;
	return (
		<span className={joinClassNames(styles['mainAgent'], styles['foldedOnly'])}>
			<StateGlyph state={agent.state} bind={agent.bind?.state} host='desktop' />
			<span className={styles['mainTitle']} data-scene-text={agent.bind?.title}>
				{agent.title}
			</span>
			{mark === undefined ? (
				<span
					className={styles['mainProvider']}
					hidden={!titled}
					data-scene-show={agent.bind?.titled}
				>
					{agent.provider}
				</span>
			) : (
				<AgentMark
					drawing={mark}
					inline
					shown={titled}
					bind={agent.bind?.titled}
					current={agent.current === true}
				/>
			)}
		</span>
	);
}

/** An Agent's row, one level under its Workspace, or a sub-Agent's, one level deeper still. Folded
 * over its sub-Agents, it lists their states on a line under its title and carries their unread
 * dot. */
function AgentRow({
	agent,
	level = 'agent',
}: {
	agent: DesktopSidebarAgent;
	level?: 'agent' | 'sub-agent';
}): ReactElement {
	const mark = AGENT_MARK_DRAWINGS.get(agent.provider);
	const titled = agent.titled !== false;
	const subAgents = agent.subAgents ?? [];
	const folded = subAgents.length > 0 && agent.unfolded !== true;
	const unread = agent.unread || (folded && subAgents.some((sub) => sub.unread));
	return (
		<div
			className={styles['agent']}
			data-level={level}
			data-current={agent.current === true ? '' : undefined}
			data-status-line={folded ? '' : undefined}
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
				<span className={styles['unread']} hidden={!unread} data-scene-show={agent.bind?.unread}>
					<span className={styles['dot']} />
				</span>
				{mark === undefined ? null : (
					<AgentMark
						drawing={mark}
						shown={titled}
						bind={agent.bind?.titled}
						current={agent.current === true}
					/>
				)}
			</span>
			{folded ? <StatusLine subAgents={subAgents} /> : null}
		</div>
	);
}

/** A folded row's line of its sub-Agents' state glyphs, most urgent first, wrapping as the width
 * needs. */
function StatusLine({ subAgents }: { subAgents: readonly DesktopSidebarSubAgent[] }): ReactElement {
	const ranked = [...subAgents].sort((left, right) => URGENCY[left.state] - URGENCY[right.state]);
	return (
		<span className={styles['statusLine']}>
			{ranked.map((sub) => (
				<StateGlyph key={sub.title} state={sub.state} host='desktop' />
			))}
		</span>
	);
}
