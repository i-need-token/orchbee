import { sessionSwitcherMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { joinClassNames } from '../../joinClassNames';
import type { Changing } from '../figure/tellStory';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './TuiSidebar.module.css';

/** An Agent row, which is the current one while its Panel has the focus (`current`). */
interface TuiSidebarAgent {
	readonly title: string;
	readonly provider: string;
	readonly state: Changing<AgentState>;
	readonly unread?: boolean;
	readonly current?: boolean;
}

/** A Workspace as both sidebars list it. */
export interface TuiSidebarWorkspace {
	readonly name: string;
	readonly branch: string;
	readonly selected?: boolean;
	readonly agents: readonly TuiSidebarAgent[];
}

/**
 * The sidebar of the terminal interface: the Session switcher with the hide toggle at the end of
 * its row, New workspace, one Project with its Workspaces and their Agents, and Settings with Help
 * at the end of its row, all on the product's chrome surface. The switcher names the default
 * Session; it and the two actions are filled blocks, as the product draws its labeled actions in
 * color, and follow the page language. An open Project shows no disclosure at rest. A Workspace's
 * disclosure leads its name a cell in from the list edge, or `▫` where it has no Agents. As the
 * product starts a Workspace, it is folded, `▸`, while it has one Agent: its branch follows its
 * name two cells on, and its second line names the Agent, without a guide. It opens, `▾`, once it
 * has a second Agent: its Agents sit one level in, their guide under the disclosure and their state
 * glyphs in the name's column, and a blank line closes their list before the next Workspace. Only the
 * selected Workspace's name and the
 * current Agent's title take primary text, and the current fill stands on the Agent's row in place of
 * its Workspace's.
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
	// Folded, the Workspace names its one Agent on its second line.
	const [main, second] = workspace.agents;
	const open = second !== undefined;
	const currentBelow = open && workspace.agents.some((agent) => agent.current === true);
	return (
		<div className={styles['group']} data-open={open ? '' : undefined}>
			<div
				className={workspace.selected ? styles['selectedWorkspace'] : styles['workspace']}
				data-current-below={currentBelow ? '' : undefined}
			>
				<div className={styles['identity']}>
					<span className={joinClassNames(styles['disclosure'], styles['foldedOnly'])}>
						{main === undefined ? '▫' : '▸'}
					</span>
					{second === undefined ? null : (
						<span className={joinClassNames(styles['disclosure'], styles['openOnly'])}>▾</span>
					)}
					<span className={styles['name']}>{workspace.name}</span>
					{main === undefined ? null : (
						<span className={joinClassNames(styles['location'], styles['foldedOnly'])}>
							{workspace.branch}
						</span>
					)}
				</div>
				{main === undefined || second !== undefined ? (
					<div
						className={joinClassNames(styles['branch'], main !== undefined && styles['openOnly'])}
					>
						{workspace.branch}
					</div>
				) : null}
				{main === undefined ? null : (
					<div className={joinClassNames(styles['mainAgent'], styles['foldedOnly'])}>
						<StateGlyph state={main.state} host='terminal' />
						<AgentText agent={main} />
					</div>
				)}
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

function AgentRow({ agent }: { agent: TuiSidebarAgent }): ReactElement {
	return (
		<div className={styles['agent']} data-current={agent.current === true ? '' : undefined}>
			<span className={styles['guide']}>{agent.current === true ? '┃' : '│'}</span>
			<StateGlyph state={agent.state} host='terminal' />
			<AgentText agent={agent} />
		</div>
	);
}

/** What names an Agent after its state glyph: its title, its product in quieter text, and its unread
 * marker. */
function AgentText({ agent }: { agent: TuiSidebarAgent }): ReactElement {
	return (
		<>
			<span className={styles['title']}>{agent.title}</span>
			<span className={styles['provider']}>· {agent.provider}</span>
			<span className={styles['unread']} hidden={agent.unread !== true}>
				•
			</span>
		</>
	);
}
