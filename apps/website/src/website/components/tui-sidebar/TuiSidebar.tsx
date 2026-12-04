import { sessionSwitcherMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { joinClassNames } from '../../joinClassNames';
import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './TuiSidebar.module.css';

/** An Agent row. `bind` names the scene values script writes into it; `shown` hides the row. */
interface TuiSidebarAgent {
	readonly title: string;
	readonly provider: string;
	readonly state: AgentState;
	readonly unread: boolean;
	readonly shown?: boolean;
	/** False while the title only names the product, which the row then names once. */
	readonly titled?: boolean;
	readonly bind?: {
		readonly state?: string;
		readonly unread?: string;
		readonly title?: string;
		readonly shown?: string;
		readonly titled?: string;
	};
}

/** A Workspace as both sidebars list it, with how far its branch is ahead of and behind its
 * upstream. */
export interface TuiSidebarWorkspace {
	readonly name: string;
	readonly branch: string;
	readonly selected?: boolean;
	readonly ahead?: number;
	readonly behind?: number;
	readonly agents: readonly TuiSidebarAgent[];
}

/**
 * The sidebar of the terminal interface: the Session switcher with the hide toggle at the end of
 * its row, New workspace, one Project with its Workspaces and their Agents, and Settings with Help
 * at the end of its row, all on the product's chrome surface. The switcher names the default
 * Session; it and the two actions are filled blocks, as the product draws its labeled actions in
 * color, and follow the page language. An open Project shows no disclosure at rest. A Workspace's
 * disclosure leads its name a cell in from the list edge, or `▫` where it has no Agents, and its
 * ahead and behind counts end its first line, as the product's default layout places them. As the
 * product starts a Workspace, it is folded, `▸`, while it has one Agent: its branch follows its
 * name two cells on, and its second line names the Agent, without a guide. It opens, `▾`, once a
 * second Agent shows: its Agents sit one level in, their guide under the disclosure and their state
 * glyphs in the name's column, and a blank line closes their list before the next Workspace. An
 * Agent whose title only names its product is named once. Only the selected Workspace's name takes
 * primary text.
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
	const { ahead = 0, behind = 0 } = workspace;
	// Folded, the Workspace names its first Agent on its second line. It opens while a second Agent
	// shows, so a scene that shows that Agent later opens the Workspace by the same key.
	const [main, second] = workspace.agents;
	const open = second !== undefined && second.shown !== false;
	return (
		<div
			className={styles['group']}
			data-open={open ? '' : undefined}
			data-scene-open={second?.bind?.shown}
		>
			<div className={workspace.selected ? styles['selectedWorkspace'] : styles['workspace']}>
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
					{ahead > 0 || behind > 0 ? (
						<span className={styles['divergence']}>
							{ahead > 0 ? <span className={styles['ahead']}>↑{ahead}</span> : null}
							{behind > 0 ? <span className={styles['behind']}>↓{behind}</span> : null}
						</span>
					) : null}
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
						<StateGlyph state={main.state} bind={main.bind?.state} host='terminal' />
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
		<div
			className={styles['agent']}
			hidden={agent.shown === false}
			data-scene-show={agent.bind?.shown}
		>
			<span className={styles['guide']}>│</span>
			<StateGlyph state={agent.state} bind={agent.bind?.state} host='terminal' />
			<AgentText agent={agent} />
		</div>
	);
}

/** What names an Agent after its state glyph: its title, its product in quieter text unless the
 * title only names the product, and its unread marker. */
function AgentText({ agent }: { agent: TuiSidebarAgent }): ReactElement {
	return (
		<>
			<span className={styles['title']} data-scene-text={agent.bind?.title}>
				{agent.title}
			</span>
			<span
				className={styles['provider']}
				hidden={agent.titled === false}
				data-scene-show={agent.bind?.titled}
			>
				· {agent.provider}
			</span>
			<span
				className={styles['unread']}
				hidden={!agent.unread}
				data-scene-show={agent.bind?.unread}
			>
				•
			</span>
		</>
	);
}
