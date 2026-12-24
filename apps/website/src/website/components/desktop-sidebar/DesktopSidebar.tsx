import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { AgentMark } from '../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../agent-mark/agent-mark-drawings';
import { Codicon, type CodiconName } from '../codicon/Codicon';
import { DesktopSidebarControls } from '../desktop-sidebar-controls/DesktopSidebarControls';
import { cueOf, present, stillOf, trackOf } from '../figure/figure-attributes';
import type { Changing, Cue, Flag } from '../figure/tellStory';
import { MachineMark, type Machine } from '../machine-mark/MachineMark';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './DesktopSidebar.module.css';

/** A sub-Agent's row: its state, title and product, and whether it is the current row. */
export interface DesktopSidebarSubAgent {
	readonly title: string;
	readonly provider: string;
	readonly state: Changing<AgentState>;
	readonly current?: Flag;
	readonly cue?: Cue;
}

/** An Agent as the sidebar lists it, with the other computer it runs on where that is not its
 * Workspace's, and the sub-Agents it started: folded under a line of their states, or `unfolded`, each
 * on a row of its own one level deeper. */
interface DesktopSidebarAgent extends DesktopSidebarSubAgent {
	readonly machine?: Machine;
	readonly subAgents?: readonly DesktopSidebarSubAgent[];
	readonly unfolded?: boolean;
	/** Names the row for a figure's pointer. */
	readonly place?: string;
}

/** How many lines the uncommitted changes of a Workspace add and remove, and when they do. */
interface DesktopSidebarChanges {
	readonly added: number;
	readonly removed?: number;
	readonly cue?: Cue;
}

/** A Workspace as the sidebar lists it: its name and the other computer it runs on, if any, over its
 * branch and its uncommitted changes, one after the other as they grow. While its files are checked out
 * or deleted, how far that is stands in the branch's place (`progress`). `under` says when the pointer
 * is on its row or its menu is open. `place` names it for a figure's pointer. */
export interface DesktopSidebarWorkspace {
	readonly name: string;
	readonly branch: string;
	readonly progress?: Changing<string>;
	readonly selected?: Flag;
	readonly under?: Flag;
	readonly machine?: Machine;
	readonly changes?: readonly DesktopSidebarChanges[];
	readonly cue?: Cue;
	/** It takes the place of the same Workspace in another condition, so it does not fade in. */
	readonly instead?: boolean;
	readonly place?: string;
	readonly agents: readonly DesktopSidebarAgent[];
}

/** The tools the Project's heading shows while the pointer is on it (`under`): its + stays pressed
 * while its menu is open (`open`), and `place` names that button for a figure's pointer. */
interface DesktopSidebarProjectTools {
	readonly under: Flag;
	readonly open: Flag;
	readonly place: string;
}

/** What a Workspace's row offers at its end while the pointer is on it. */
const ROW_TOOLS: readonly CodiconName[] = ['add', 'ellipsis', 'close'];

// A folded row's sub-Agents stand most urgent first, as the product ranks them: waiting for the
// person, failed, done, working, then idle, each state in the order the sub-Agents started.
const URGENCY: Readonly<Record<AgentState, number>> = {
	attention: 0,
	failed: 1,
	done: 2,
	working: 3,
	idle: 4,
};

/** What shows until `cue` begins. */
function until({ from, shown }: Cue): Cue {
	return { from: 0, until: from, shown: !shown };
}

/**
 * The sidebar of the desktop application: the sidebar button and the Session switcher after it,
 * New workspace and Search, one Project with its Workspaces and their Agents, and the Settings gear
 * alone in the footer, as a release build shows it while no update is offered and the pointer is
 * elsewhere. A Workspace takes two lines: its folder, open while its Agents show, or a globe where it
 * runs on another computer, whose name ends the line, and its name; then its branch, and at the line's
 * end the lines its uncommitted changes add and remove. Its Agents follow one level deeper, each with
 * its state glyph and title and its product's mark at the row's end, or with its product's name after
 * the title where that has none. An Agent with sub-Agents lists their states on a line under its row
 * while folded, and unfolded, their rows one level deeper. The current row takes the current fill,
 * which its selected Workspace then leaves to it. The labels of the two fixed rows are product chrome
 * and follow the page language. It is a DesktopWindow's `sidebar`.
 */
export function DesktopSidebar({
	project,
	projectTools,
	workspaces,
}: {
	project: string;
	projectTools?: DesktopSidebarProjectTools;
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
				<div
					className={styles['project']}
					data-active={present(projectTools?.under)}
					data-actives={trackOf(projectTools?.under)}
				>
					<span className={styles['projectName']}>{project}</span>
					{projectTools === undefined ? null : <ProjectTools tools={projectTools} />}
				</div>
				<div className={styles['list']}>
					{workspaces.map((workspace) => (
						// Workspaces of one name on two machines are two Workspaces.
						<WorkspaceRows
							key={`${workspace.name} ${workspace.machine?.name ?? ''} ${String(workspace.progress === undefined)}`}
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

/** A heading's own tools: its ⌄ after its name, and at its end + and ⋯. */
function ProjectTools({
	tools: { open, place },
}: {
	tools: DesktopSidebarProjectTools;
}): ReactElement {
	return (
		<>
			<span className={styles['fold']}>
				<Codicon name='chevron-down' />
			</span>
			<span className={styles['tools']}>
				<span
					className={styles['tool']}
					data-active={present(open)}
					data-actives={trackOf(open)}
					data-place={place}
				>
					<Codicon name='add' />
				</span>
				<span className={styles['tool']}>
					<Codicon name='ellipsis' />
				</span>
			</span>
		</>
	);
}

function WorkspaceRows({ workspace }: { workspace: DesktopSidebarWorkspace }): ReactElement {
	const { agents, changes = [], machine, progress, under } = workspace;
	return (
		<div
			className={styles['workspace']}
			data-cue={cueOf(workspace.cue)}
			data-cut={workspace.instead === true ? '' : undefined}
		>
			<div
				className={styles['row']}
				data-selected={present(workspace.selected)}
				data-selects={trackOf(workspace.selected)}
				data-active={present(under)}
				data-actives={trackOf(under)}
			>
				{workspace.place === undefined ? null : (
					<span className={styles['place']} data-place={workspace.place} />
				)}
				<span className={styles['line1']}>
					<Lead workspace={workspace} />
					<span className={styles['name']}>{workspace.name}</span>
					{machine === undefined ? null : (
						<span className={styles['nameEnd']}>
							<MachineMark machine={machine} besideGlyph />
						</span>
					)}
					{under === undefined ? null : (
						<span className={styles['tools']}>
							{ROW_TOOLS.map((name) => (
								<span className={styles['tool']} key={name}>
									<Codicon name={name} />
								</span>
							))}
						</span>
					)}
				</span>
				<span className={styles['line2']}>
					{progress === undefined ? (
						<span className={styles['lineText']}>{workspace.branch}</span>
					) : (
						<span
							className={styles['lineText']}
							data-clock={stillOf(progress)}
							data-clocks={trackOf(progress)}
						/>
					)}
					{changes.map(({ added, removed = 0, cue }) => (
						<span className={styles['changes']} key={`${added} ${removed}`} data-cue={cueOf(cue)}>
							{added > 0 ? <span className={styles['added']}>+{added}</span> : null}
							{removed > 0 ? <span className={styles['removed']}>−{removed}</span> : null}
						</span>
					))}
				</span>
			</div>
			{agents.length === 0 ? null : (
				<div className={styles['agents']}>
					{agents.flatMap((agent) => [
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

/** What leads a Workspace's row: a turning arc while its files are checked out or deleted, a globe on
 * another computer, and here a folder, open over its Agents from when the first of them starts. */
function Lead({
	workspace: { agents, machine, progress },
}: {
	workspace: DesktopSidebarWorkspace;
}): ReactElement {
	const [first] = agents;
	if (progress !== undefined)
		return (
			<span className={styles['lead']}>
				<span className={styles['turning']} data-turns=''>
					<Codicon name='loading' />
				</span>
			</span>
		);
	if (machine !== undefined || first?.cue === undefined || agents.some(({ cue }) => !cue))
		return (
			<span className={styles['lead']}>
				<Codicon name={leadIcon(machine !== undefined, first !== undefined)} />
			</span>
		);
	return (
		<>
			<span className={styles['lead']} data-cut='' data-cue={cueOf(until(first.cue))}>
				<Codicon name='folder' />
			</span>
			<span className={styles['lead']} data-cut='' data-cue={cueOf(first.cue)}>
				<Codicon name='folder-opened' />
			</span>
		</>
	);
}

function leadIcon(elsewhere: boolean, open: boolean): CodiconName {
	if (elsewhere) return 'globe';
	return open ? 'folder-opened' : 'folder';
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
				{agent.machine === undefined ? null : <MachineMark machine={agent.machine} besideGlyph />}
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
