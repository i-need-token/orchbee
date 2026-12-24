import { sessionSwitcherMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import type { Changing } from '../figure/tellStory';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './TuiSidebar.module.css';

/** An Agent row, which is the current one while its Panel has the focus (`current`). */
interface TuiSidebarAgent {
	readonly title: string;
	readonly provider: string;
	readonly state: Changing<AgentState>;
	readonly current?: boolean;
}

/** How many lines the uncommitted changes of a Workspace add and remove. */
interface TuiSidebarChanges {
	readonly added: number;
	readonly removed: number;
}

/** A Workspace as both sidebars list it. */
export interface TuiSidebarWorkspace {
	readonly name: string;
	readonly branch: string;
	readonly selected?: boolean;
	readonly changes?: readonly TuiSidebarChanges[];
	readonly agents: readonly TuiSidebarAgent[];
}

/**
 * The sidebar of the terminal interface: the Session switcher with the hide toggle at the end of
 * its row, New workspace and Search, one Project with its Workspaces and their Agents, and Settings
 * with Help at the end of its row, all on the product's chrome surface. The switcher names the default
 * Session; it and the three actions are filled blocks, as the product draws its labeled actions in
 * color, and follow the page language. An open Project shows no disclosure at rest. A Workspace takes
 * two rows: its disclosure a cell in from the list edge and its name, then its branch, with the lines
 * its uncommitted changes add and remove at the row's end. Its Agents sit one level in, their guide
 * under the disclosure and their state glyphs in the name's column, and a blank line closes their list
 * before the next Workspace. Only the selected Workspace's name and the current Agent's title take
 * primary text, and the current fill stands on the Agent's row in place of its Workspace's.
 */
export function TuiSidebar({
	project,
	workspaces,
}: {
	project: string;
	workspaces: readonly TuiSidebarWorkspace[];
}): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<div className={styles['sidebar']}>
			<div className={styles['action']}>
				<span className={styles['labeledAction']}>{t(sessionSwitcherMessages.defaultLabel)} ▾</span>
				<span className={styles['secondary']}>[«]</span>
			</div>
			<div className={styles['action']}>
				<span className={styles['labeledAction']}>{t(workbenchMessages.sidebarNewWorkspace)}</span>
			</div>
			<div className={styles['action']}>
				<span className={styles['labeledAction']}>{t(workbenchMessages.search)}</span>
			</div>
			<div className={styles['tree']}>
				<div className={styles['project']}>{project}</div>
				{workspaces.map((workspace) => (
					<WorkspaceRows key={workspace.name} workspace={workspace} />
				))}
			</div>
			<div className={styles['action']}>
				<span className={styles['labeledAction']}>{t(workbenchMessages.settings)}</span>
				<span className={styles['secondary']}>[?]</span>
			</div>
		</div>
	);
}

function WorkspaceRows({ workspace }: { workspace: TuiSidebarWorkspace }): ReactElement {
	const { name, branch, changes = [], agents } = workspace;
	return (
		<div className={styles['group']}>
			<div className={styles['workspace']} data-selected={workspace.selected ? '' : undefined}>
				<div className={styles['line']}>
					<span className={styles['disclosure']}>▾</span>
					<span className={styles['name']}>{name}</span>
				</div>
				<div className={styles['line']}>
					<span className={styles['branch']}>{branch}</span>
					{changes.map(({ added, removed }) => (
						<span className={styles['changes']} key={added}>
							<span className={styles['added']}>+{added}</span>{' '}
							<span className={styles['removed']}>−{removed}</span>
						</span>
					))}
				</div>
			</div>
			<div className={styles['agents']}>
				{agents.map((agent) => (
					<AgentRow key={`${agent.provider} ${agent.title}`} agent={agent} />
				))}
			</div>
		</div>
	);
}

function AgentRow({ agent }: { agent: TuiSidebarAgent }): ReactElement {
	return (
		<div className={styles['agent']} data-current={agent.current === true ? '' : undefined}>
			<span className={styles['guide']}>{agent.current === true ? '┃' : '│'}</span>
			<StateGlyph state={agent.state} host='terminal' />
			<span className={styles['title']}>{agent.title}</span>
			<span className={styles['provider']}>· {agent.provider}</span>
		</div>
	);
}
