import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { joinClassNames } from '../../joinClassNames';
import { AgentMark } from '../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../agent-mark/agent-mark-drawings';
import { Codicon, type CodiconName } from '../codicon/Codicon';
import { DesktopSidebarControls } from '../desktop-sidebar-controls/DesktopSidebarControls';
import { cueOf, present, stillOf, trackOf } from '../figure/figure-attributes';
import type { Changing, Cue, Flag } from '../figure/tellStory';
import { MachineMark, type Machine } from '../machine-mark/MachineMark';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './DesktopSidebar.module.css';

/** A sub-Agent's row: its state, title and product, its unread dot, and whether it is the current
 * row. */
export interface DesktopSidebarSubAgent {
	readonly title: string;
	readonly provider: string;
	readonly state: Changing<AgentState>;
	readonly unread?: boolean | Cue;
	readonly current?: Flag;
	readonly cue?: Cue;
}

/** An Agent as the sidebar lists it, with the sub-Agents it started: folded under a line of their
 * states, or `unfolded`, each on a row of its own one level deeper. */
interface DesktopSidebarAgent extends DesktopSidebarSubAgent {
	readonly subAgents?: readonly DesktopSidebarSubAgent[];
	readonly unfolded?: boolean;
	/** Names the row for a figure's pointer. */
	readonly place?: string;
}

/** A Workspace as the sidebar lists it, with the machine it runs on, whose mark it writes after its
 * name, and how many commits its branch is ahead of its upstream (`ahead`). It lists its Agents from
 * the second on, or while the person opened it (`open`). `place` names it for a figure's pointer. */
export interface DesktopSidebarWorkspace {
	readonly name: string;
	readonly branch: string;
	readonly selected?: Flag;
	readonly machine?: Machine;
	readonly ahead?: number;
	readonly open?: Flag;
	readonly cue?: Cue;
	readonly place?: string;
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
 * New workspace and Search, one Project with its Workspaces and their Agents, and the Settings gear
 * alone in the footer, as a release build shows it while no update is offered and the pointer is
 * elsewhere: an open Project shows no chevron, and each Workspace leads with its folder, open while
 * its Agents show, one level above them. As the product starts a Workspace, it is folded while it has
 * one Agent, and its row stands for that Agent: the branch follows the name in quieter text, and the
 * second line gives the Agent's state glyph and title, and ends with its product's mark. It opens
 * once it has a second Agent. An Agent row ends with its product's mark, or names the product after its
 * title where it has none. An Agent with sub-Agents lists their states on a line under its row while
 * folded, and unfolded, their rows one level deeper. The current row takes the current fill, which
 * its selected Workspace then leaves to it. Every state glyph takes the product's 12 px. The labels of
 * the two fixed rows are product chrome and follow the page language. It is a DesktopWindow's
 * `sidebar`.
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
			<div className={styles['fixed']}>
				<FixedRow icon='add' label={t(workbenchMessages.sidebarNewWorkspace)} />
				<FixedRow icon='search' label={t(workbenchMessages.search)} />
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

function FixedRow({ icon, label }: { icon: CodiconName; label: string }): ReactElement {
	return (
		<div className={styles['fixedRow']}>
			<span className={styles['itemIcon']}>
				<Codicon name={icon} />
			</span>
			<span className={styles['label']}>{label}</span>
		</div>
	);
}

function WorkspaceRows({ workspace }: { workspace: DesktopSidebarWorkspace }): ReactElement {
	const { ahead = 0 } = workspace;
	// Folded, the Workspace row stands for its one Agent, and its end repeats that Agent's unread dot.
	const [main, second] = workspace.agents;
	const listed = second !== undefined || workspace.open !== undefined;
	const open = workspace.open ?? second !== undefined;
	return (
		<div
			className={styles['workspace']}
			data-open={present(open)}
			data-opens={trackOf(open)}
			data-cue={cueOf(workspace.cue)}
		>
			<div
				className={styles['row']}
				data-selected={present(workspace.selected)}
				data-selects={trackOf(workspace.selected)}
			>
				{workspace.place === undefined ? null : (
					<span className={styles['place']} data-place={workspace.place} />
				)}
				<span className={styles['line1']}>
					<span className={joinClassNames(styles['folder'], styles['foldedOnly'])}>
						<Codicon name='folder' />
					</span>
					{!listed ? null : (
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
				{main === undefined || listed ? (
					<span
						className={joinClassNames(styles['line2'], main !== undefined && styles['openOnly'])}
					>
						<span className={styles['lineText']}>{workspace.branch}</span>
					</span>
				) : null}
				{main === undefined ? null : <MainAgentLine agent={main} />}
				{ahead > 0 || main !== undefined ? (
					<span className={styles['endInfo']}>
						{ahead > 0 ? <span className={styles['ahead']}>↑{ahead}</span> : null}
						{main === undefined ? null : (
							<span className={styles['foldedOnly']}>
								<UnreadDot unread={main.unread} />
							</span>
						)}
					</span>
				) : null}
			</div>
			{!listed ? null : (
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

/** The product's 6 px mark of an Agent that has something the person has not seen. */
function UnreadDot({ unread }: { unread: boolean | Cue | undefined }): ReactElement {
	return typeof unread === 'object' ? (
		<span className={styles['dot']} data-cue={cueOf(unread)} />
	) : (
		<span className={styles['dot']} hidden={unread !== true} />
	);
}

/** The second line of a folded Workspace: its first Agent's state glyph and title, and its product's
 * mark at the line's end, at the line's text size, or the product's name after the title in quieter
 * text where it has none. */
function MainAgentLine({ agent }: { agent: DesktopSidebarAgent }): ReactElement {
	const mark = AGENT_MARK_DRAWINGS.get(agent.provider);
	return (
		<span className={joinClassNames(styles['mainAgent'], styles['foldedOnly'])}>
			<StateGlyph state={agent.state} host='desktop' />
			<span className={styles['mainTitle']}>{agent.title}</span>
			{mark === undefined ? (
				<span className={styles['mainProvider']}>{agent.provider}</span>
			) : (
				<AgentMark drawing={mark} inline current={agent.current ?? false} />
			)}
		</span>
	);
}

/** An Agent's row, one level under its Workspace, or a sub-Agent's, one level deeper still. Folded
 * over its sub-Agents, it lists their states on a line under its title. */
function AgentRow({
	agent,
	level = 'agent',
}: {
	agent: DesktopSidebarAgent;
	level?: 'agent' | 'sub-agent';
}): ReactElement {
	const mark = AGENT_MARK_DRAWINGS.get(agent.provider);
	const { current = false, subAgents = [] } = agent;
	const folded = subAgents.length > 0 && agent.unfolded !== true;
	return (
		<div
			className={styles['agent']}
			data-level={level}
			data-current={present(current)}
			data-currents={trackOf(current)}
			data-status-line={folded ? '' : undefined}
			data-cue={cueOf(agent.cue)}
		>
			{agent.place === undefined ? null : (
				<span className={styles['place']} data-place={agent.place} />
			)}
			<span className={styles['glyph']}>
				<StateGlyph state={agent.state} host='desktop' />
			</span>
			<span className={styles['text']}>
				<span className={styles['title']}>{agent.title}</span>
				{mark === undefined ? <span className={styles['provider']}>{agent.provider}</span> : null}
			</span>
			<span className={styles['end']}>
				<span className={styles['unread']}>
					<UnreadDot unread={agent.unread} />
				</span>
				{mark === undefined ? null : <AgentMark drawing={mark} current={current} />}
			</span>
			{folded ? <StatusLine subAgents={subAgents} /> : null}
		</div>
	);
}

/** A folded row's line of its sub-Agents' state glyphs, most urgent first, wrapping as the width
 * needs. */
function StatusLine({ subAgents }: { subAgents: readonly DesktopSidebarSubAgent[] }): ReactElement {
	const ranked = [...subAgents].sort(
		(left, right) => URGENCY[stillOf(left.state)] - URGENCY[stillOf(right.state)],
	);
	return (
		<span className={styles['statusLine']}>
			{ranked.map((sub) => (
				<span key={sub.title} className={styles['status']} data-cue={cueOf(sub.cue)}>
					<StateGlyph state={sub.state} host='desktop' />
				</span>
			))}
		</span>
	);
}
