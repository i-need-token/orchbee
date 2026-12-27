import type { ReactElement } from 'react';

import { cueOf, present, stillOf, trackOf } from '../figure/figure-attributes';
import type { Changing, Cue, Flag } from '../figure/tellStory';
import { MachineMark, type Machine } from '../machine-mark/MachineMark';
import { NavigationMark, type NavigationMarkColor } from '../navigation-mark/NavigationMark';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './DesktopProjectList.module.css';

/** A sub-Agent as the list shows it: its title and state. */
interface ListedSubAgent {
	readonly title: string;
	readonly state: Changing<AgentState>;
}

/** An Agent as the Sidebar lists it, with whether it is the current row, the other computer it runs on,
 * which its row ends with, and the sub-Agents it started, folded under a line of their states. */
interface ListedAgent extends ListedSubAgent {
	readonly current?: Flag;
	readonly cue?: Cue;
	readonly machine?: Machine;
	readonly subAgents?: readonly ListedSubAgent[];
	/** Names the row for a figure's pointer. */
	readonly place?: string;
}

/** A Workspace as the Sidebar lists it: its icon and its name over its branch, then its Agents. */
export interface ListedWorkspace {
	readonly name: string;
	readonly color: NavigationMarkColor;
	readonly branch: string;
	readonly selected?: Flag;
	readonly agents: readonly ListedAgent[];
}

/** A Project as the Sidebar lists it: its heading over its Workspaces. */
export interface ListedProject {
	readonly name: string;
	readonly workspaces: readonly ListedWorkspace[];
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
 * The Projects of the desktop application's Sidebar with their Workspaces and those' Agents. A Workspace
 * takes two lines, its name after its icon and its branch below. Its Agents hang under the icon, each by
 * a curved line, with their state and title. An Agent with sub-Agents lists their states on a line under
 * its row. The current row alone is raised.
 */
export function DesktopProjectList({
	projects,
}: {
	projects: readonly ListedProject[];
}): ReactElement {
	return (
		<div className={styles['list']}>
			{projects.map(({ name, workspaces }) => (
				<div className={styles['project']} key={name}>
					<div className={styles['heading']}>
						<span className={styles['projectName']}>{name}</span>
					</div>
					<div className={styles['workspaces']}>
						{workspaces.map((workspace) => (
							<WorkspaceRows key={workspace.name} workspace={workspace} />
						))}
					</div>
				</div>
			))}
		</div>
	);
}

function WorkspaceRows({
	workspace: { agents, branch, color, name, selected },
}: {
	workspace: ListedWorkspace;
}): ReactElement {
	return (
		<div className={styles['workspace']}>
			<div
				className={styles['row']}
				data-selected={present(selected)}
				data-selects={trackOf(selected)}
			>
				<span className={styles['line1']}>
					<span className={styles['lead']}>
						<NavigationMark name={name} color={color} />
					</span>
					<span className={styles['name']}>{name}</span>
				</span>
				<span className={styles['line2']}>
					<span className={styles['lineText']}>{branch}</span>
				</span>
			</div>
			{agents.map((agent) => (
				<AgentRow key={agent.title} agent={agent} />
			))}
		</div>
	);
}

/** An Agent's row, one level under its Workspace. */
function AgentRow({ agent }: { agent: ListedAgent }): ReactElement {
	const { current = false, subAgents = [] } = agent;
	return (
		<div
			className={styles['agent']}
			data-current={present(current)}
			data-currents={trackOf(current)}
			data-status-line={subAgents.length > 0 ? '' : undefined}
			data-cue={cueOf(agent.cue)}
		>
			{agent.place === undefined ? null : (
				<span className={styles['place']} data-place={agent.place} />
			)}
			<span className={styles['glyph']}>
				<StateGlyph state={agent.state} host='desktop' sign />
			</span>
			<span className={styles['title']}>{agent.title}</span>
			{agent.machine === undefined ? null : (
				<span className={styles['end']}>
					<MachineMark machine={agent.machine} />
				</span>
			)}
			{subAgents.length > 0 ? <StatusLine subAgents={subAgents} /> : null}
		</div>
	);
}

/** A folded row's line of its sub-Agents' state glyphs, most urgent first, wrapping as the width
 * needs. */
function StatusLine({ subAgents }: { subAgents: readonly ListedSubAgent[] }): ReactElement {
	const ranked = [...subAgents].sort(
		(left, right) => URGENCY[stillOf(left.state)] - URGENCY[stillOf(right.state)],
	);
	return (
		<span className={styles['statusLine']}>
			{ranked.map((sub) => (
				<span key={sub.title} className={styles['status']}>
					<StateGlyph state={sub.state} host='desktop' />
				</span>
			))}
		</span>
	);
}
