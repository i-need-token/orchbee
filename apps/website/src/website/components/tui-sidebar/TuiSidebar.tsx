import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { StateGlyph, type AgentState } from '../state-glyph/StateGlyph';
import styles from './TuiSidebar.module.css';

/** An Agent row. `bind` names the scene values script writes into it; `shown` hides the row. */
interface TuiSidebarAgent {
	readonly title: string;
	readonly provider: string;
	readonly state: AgentState;
	readonly unread: boolean;
	readonly shown?: boolean;
	readonly bind?: {
		readonly state?: string;
		readonly unread?: string;
		readonly title?: string;
		readonly shown?: string;
	};
}

export interface TuiSidebarWorkspace {
	readonly name: string;
	readonly branch: string;
	readonly selected?: boolean;
	readonly agents: readonly TuiSidebarAgent[];
}

/**
 * The sidebar of the terminal interface: New workspace, one Project with its Workspaces and their
 * Agents, and Settings. The two actions are product chrome and follow the page language. An open
 * Project shows no disclosure at rest. A Workspace's disclosure leads its name at the list edge, or
 * `▫` where it has no Agents; its Agents sit one level in, their guide under the disclosure and
 * their state glyphs in the name's column, and a blank line closes their list before the next
 * Workspace. A Workspace with one Agent is folded, `▸`, as the product starts it: its branch follows
 * its name two cells on, and its second line names the Agent, without a guide. Only the selected
 * Workspace's name takes primary text.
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
				<span>[ {t(workbenchMessages.sidebarNewWorkspace)} ]</span>
				<span className={styles['dim']}>[«]</span>
			</div>
			<div className={styles['tree']}>
				<div className={styles['project']}>{project}</div>
				{workspaces.map((workspace) => (
					<WorkspaceRows key={workspace.name} workspace={workspace} />
				))}
			</div>
			<div className={styles['action']}>
				<span>[ {t(workbenchMessages.settings)} ]</span>
				<span className={styles['dim']}>[?]</span>
			</div>
		</div>
	);
}

function WorkspaceRows({ workspace }: { workspace: TuiSidebarWorkspace }): ReactElement {
	// Folded with its one Agent, the Workspace names that Agent on its second line; more Agents show
	// beneath it.
	const main = workspace.agents.length === 1 ? workspace.agents[0] : undefined;
	const expanded = workspace.agents.length > 1;
	let disclosure = '▫';
	if (expanded) disclosure = '▾';
	else if (main !== undefined) disclosure = '▸';
	return (
		<>
			<div className={workspace.selected ? styles['selectedWorkspace'] : styles['workspace']}>
				<div className={styles['identity']}>
					<span className={styles['disclosure']}>{disclosure}</span>
					<span className={styles['name']}>{workspace.name}</span>
					{main === undefined ? null : (
						<span className={styles['location']}>{workspace.branch}</span>
					)}
				</div>
				{main === undefined ? (
					<div className={styles['branch']}>{workspace.branch}</div>
				) : (
					<div className={styles['mainAgent']}>
						<StateGlyph state={main.state} bind={main.bind?.state} />
						<AgentText agent={main} />
					</div>
				)}
			</div>
			{expanded ? (
				<div className={styles['agents']}>
					{workspace.agents.map((agent) => (
						<AgentRow key={`${agent.provider} ${agent.title}`} agent={agent} />
					))}
				</div>
			) : null}
		</>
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
			<StateGlyph state={agent.state} bind={agent.bind?.state} />
			<AgentText agent={agent} />
		</div>
	);
}

/** What names an Agent after its state glyph: its title, its product in quieter text, and its
 * unread marker. */
function AgentText({ agent }: { agent: TuiSidebarAgent }): ReactElement {
	return (
		<>
			<span className={styles['title']} data-scene-text={agent.bind?.title}>
				{agent.title}
			</span>
			<span className={styles['provider']}>· {agent.provider}</span>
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
