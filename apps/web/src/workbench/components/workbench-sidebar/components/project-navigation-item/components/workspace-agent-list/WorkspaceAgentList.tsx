import { ContextMenu, ContextMenuTrigger, ProductIcon } from '@orchbee/ui/components';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { useId, type MouseEvent, type ReactNode } from 'react';

import { AgentStateGlyph } from '../../../../../../../agent-state-glyph';
import type { WorkbenchAgentRowEnd } from '../../../../../../../workbench-layout-storage';
import type { WorkbenchRunningClock } from '../../../../../../model/WorkbenchRunningClock';
import type {
	WorkbenchMainAgentRowView,
	WorkbenchWorkspaceAgentOverviewView,
	WorkbenchWorkspaceAgentRowView,
	WorkbenchWorkspaceTerminalRowView,
} from '../../../../../../types/workbench-agent-overview';
import type {
	WorkbenchMachineMark,
	WorkbenchMachineMarks,
} from '../../../../../../types/workbench-other-machines';
import {
	buildWorkbenchAgentRowMenu,
	workbenchAgentRowMenuSubject,
	type WorkbenchAgentRowMenuEntry,
	type WorkbenchAgentRowMenuHandlers,
} from '../../../../../../utils/workbench-agent-row-menu';
import { WorkbenchActionContextMenuContent } from '../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { useAgentStateClock } from '../../../../hooks/useAgentStateClock';
import type { WorkbenchProjectNavigationMessages } from '../../../../types/workbench-sidebar-types';
import { sidebarRowMachine } from '../../../../utils/sidebarRowMachine';
import { WorkspaceAgentEnd } from '../workspace-agent-end/WorkspaceAgentEnd';
import { WorkspaceAgentStatusLine } from '../workspace-agent-status-line/WorkspaceAgentStatusLine';
import { WorkspaceAgentTime } from '../workspace-agent-time/WorkspaceAgentTime';
import styles from './WorkspaceAgentList.module.css';

/** Opens a row's terminal; a main terminal that runs no Agent opens without the Agent check. */
type WorkspaceAgentNavigate = (presentationId: TerminalPresentationId, terminal: boolean) => void;

interface WorkspaceAgentListProps {
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly menuHandlers: WorkbenchAgentRowMenuHandlers;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly navigate: WorkspaceAgentNavigate;
	readonly overview: WorkbenchWorkspaceAgentOverviewView;
	/** What the person has every row show at its end. */
	readonly rowEnd: WorkbenchAgentRowEnd;
	readonly toggleMainAgentRow: (panelId: string) => void;
}

type ListEntry =
	| { readonly kind: 'main'; readonly row: WorkbenchMainAgentRowView }
	| {
			readonly kind: 'sub-agent';
			/** The main terminal it is under, whose machine it is on unless it names its own. */
			readonly main: TerminalPresentationId;
			readonly row: WorkbenchWorkspaceAgentRowView;
	  };

/**
 * The rows beneath a Workspace. Each Panel that holds an Agent has a main Agent row, in canonical
 * Tab and Panel order, that names its main terminal as an Agent row does, or by the terminal icon and
 * name where it runs no Agent. A row with sub-Agents starts folded: its glyph turns into a disclosure
 * arrow under the pointer or focus, and folded, a status line under it lists its sub-Agents' states.
 * Unfolded, its sub-Agent rows follow one level deeper. The rows' times count to one clock, which
 * runs only while a row says a time.
 */
export function WorkspaceAgentList({
	acknowledgeAgentCompletion,
	machineMarks,
	menuHandlers,
	messages,
	navigate,
	overview,
	rowEnd,
	toggleMainAgentRow,
}: WorkspaceAgentListProps): ReactNode {
	const clock = useAgentStateClock();
	// The machine a row's card names, whichever level it was chosen at.
	const machineOf = (levels: readonly TerminalPresentationId[]): WorkbenchMachineMark | null =>
		sidebarRowMachine(machineMarks, [
			...levels.map((presentationId) => machineMarks?.agents[presentationId]),
			machineMarks?.workspaces[overview.workspaceId],
		]);
	const entries: readonly ListEntry[] = overview.mainRows.flatMap((row): ListEntry[] => [
		{ kind: 'main', row },
		...(row.expanded
			? row.subRows.map(
					(sub): ListEntry => ({
						kind: 'sub-agent',
						main: row.main.presentationId,
						row: sub,
					}),
				)
			: []),
	]);
	const lastMain = entries.map((entry) => entry.kind).lastIndexOf('main');
	return (
		<ul className={styles['list']} data-slot='workbench-sidebar-workspace-agents'>
			{entries.map((entry, index) => {
				const first = index === 0;
				const mainRowFollows = index < lastMain;
				if (entry.kind !== 'main') {
					const { row } = entry;
					return (
						<WorkspaceAgentRow
							key={row.presentationId}
							acknowledgeAgentCompletion={acknowledgeAgentCompletion}
							clock={clock}
							first={first}
							mainRowFollows={mainRowFollows}
							navigate={navigate}
							accessibleLabel={row.accessibleLabel}
							current={row.current}
							level={entry.kind}
							machine={machineOf([row.presentationId, entry.main])}
							menuEntries={buildWorkbenchAgentRowMenu(
								workbenchAgentRowMenuSubject(row),
								messages,
								menuHandlers,
							)}
							row={row}
							rowEnd={rowEnd}
						/>
					);
				}
				const { row } = entry;
				const folded = row.subRows.length > 0 && !row.expanded;
				return (
					<WorkspaceAgentRow
						key={row.panelId}
						acknowledgeAgentCompletion={acknowledgeAgentCompletion}
						clock={clock}
						first={first}
						mainRowFollows={mainRowFollows}
						navigate={navigate}
						accessibleLabel={row.accessibleLabel}
						current={row.current}
						fold={
							row.subRows.length === 0
								? undefined
								: {
										expanded: row.expanded,
										label: row.expanded ? row.foldLabel : row.unfoldLabel,
										toggle: () => toggleMainAgentRow(row.panelId),
									}
						}
						level='agent'
						machine={machineOf([row.main.presentationId])}
						menuEntries={buildWorkbenchAgentRowMenu(
							workbenchAgentRowMenuSubject(row.main),
							messages,
							menuHandlers,
						)}
						row={row.main}
						rowEnd={rowEnd}
						statusLine={folded ? <WorkspaceAgentStatusLine glyphs={row.subGlyphs} /> : undefined}
					/>
				);
			})}
		</ul>
	);
}

interface WorkspaceAgentRowProps {
	readonly accessibleLabel: string;
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	/** What the row's time counts to. */
	readonly clock: WorkbenchRunningClock;
	readonly current: boolean;
	readonly first: boolean;
	/** The disclosure a main Agent row with sub-Agents shows in its glyph's place. */
	readonly fold?:
		| { readonly expanded: boolean; readonly label: string; readonly toggle: () => void }
		| undefined;
	/** A main Agent row sits one level in; a sub-Agent row two. */
	readonly level: 'agent' | 'sub-agent';
	/** The machine its terminal runs on where that is not this computer. */
	readonly machine: WorkbenchMachineMark | null;
	/** Whether a main Agent row follows below, so the Workspace's line runs on past this row. */
	readonly mainRowFollows: boolean;
	readonly menuEntries: readonly WorkbenchAgentRowMenuEntry[];
	readonly navigate: WorkspaceAgentNavigate;
	readonly row: WorkbenchWorkspaceAgentRowView | WorkbenchWorkspaceTerminalRowView;
	readonly rowEnd: WorkbenchAgentRowEnd;
	/** A folded main Agent row's sub-Agents' states, beneath its line. */
	readonly statusLine?: ReactNode;
}

/**
 * One row: its sign, the state's hexagon or the terminal icon, then the title, which has the rest of
 * the row's width but for what the person has the rows show at their end, nothing at first. The
 * hexagon keeps its state's color whatever the row's state. The title is the product's name where
 * nothing names the Agent. How long the row's state has lasted, in its largest whole unit and only
 * from the first minute on, describes the row's control in words, shown or not; the Sidebar's card
 * beside the row shows it, with the whole title, the product and more of the Agent. A press anywhere
 * on the row but its fold opens its terminal. The current row takes the current fill across its whole
 * width, as the Workspace above it does. A double-click on a finished Agent marks its turn as seen,
 * as typing into it does, where the Server takes that. A right-click opens the row's menu, where it
 * has one.
 */
function WorkspaceAgentRow({
	accessibleLabel,
	acknowledgeAgentCompletion,
	clock,
	current,
	first,
	fold,
	level,
	machine,
	mainRowFollows,
	menuEntries,
	navigate,
	row,
	rowEnd,
	statusLine,
}: WorkspaceAgentRowProps): ReactNode {
	const agent = row.kind === 'agent' ? row : null;
	const since = agent?.since ?? null;
	const timeId = useId();
	let title: string;
	if (agent === null) {
		title = row.kind === 'terminal' ? row.title : '';
	} else if (agent.titleLabel === '') {
		title = agent.agentLabel;
	} else {
		title = agent.titleLabel;
	}
	// Portaled menus are not inside the row, so only a click within it opens the terminal.
	const within = (event: MouseEvent<HTMLLIElement>) =>
		event.target instanceof Node && event.currentTarget.contains(event.target);
	const open = (event: MouseEvent<HTMLLIElement>) => {
		if (within(event)) navigate(row.presentationId, agent === null);
	};
	const acknowledge = (event: MouseEvent<HTMLLIElement>) => {
		if (agent?.finished === true && within(event)) acknowledgeAgentCompletion?.(row.presentationId);
	};
	const glyph = (
		<span className={styles['glyph']}>
			{agent === null ? (
				<ProductIcon name='terminal' />
			) : (
				<AgentStateGlyph size='sign' status={agent.status} />
			)}
		</span>
	);
	const content = (
		<>
			<button
				aria-current={current ? 'true' : undefined}
				aria-describedby={since === null ? undefined : timeId}
				aria-label={accessibleLabel}
				className={styles['rowMain']}
				data-sidebar-nav={level}
				data-slot='workbench-sidebar-workspace-agent'
				tabIndex={-1}
				type='button'
			/>
			{fold === undefined ? (
				glyph
			) : (
				<span className={styles['lead']}>
					{glyph}
					<button
						aria-expanded={fold.expanded}
						data-sidebar-fold=''
						aria-label={fold.label}
						className={styles['fold']}
						data-navigation-reorder-excluded='true'
						tabIndex={-1}
						type='button'
						onClick={(event) => {
							event.stopPropagation();
							fold.toggle();
						}}
						onDoubleClick={(event) => event.stopPropagation()}
					>
						<span className={styles['foldIcon']} data-open={fold.expanded || undefined}>
							<ProductIcon name='chevron-right' size='disclosure' />
						</span>
					</button>
				</span>
			)}
			<span className={styles['text']}>
				<span className={styles['title']}>{title}</span>
			</span>
			<WorkspaceAgentEnd clock={clock} machine={machine} row={row} shown={rowEnd} />
			{since === null ? null : (
				<WorkspaceAgentTime clock={clock} descriptionId={timeId} since={since} />
			)}
			{statusLine === undefined ? null : <span className={styles['statusLine']}>{statusLine}</span>}
		</>
	);
	const item = (
		<li
			className={styles['row']}
			data-agent-row=''
			data-current={current || undefined}
			data-first={first || undefined}
			data-foldable={fold === undefined ? undefined : ''}
			data-level={level}
			data-machine-mark-host=''
			data-main-follows={mainRowFollows || undefined}
			data-navigation-reorder-excluded='true'
			data-presentation-id={row.presentationId}
			data-status-line={statusLine === undefined ? undefined : ''}
			onClick={open}
			onDoubleClick={acknowledge}
		>
			{content}
		</li>
	);
	// A sub-Agent row offers only Close and the confirmations, so a Server that serves neither leaves
	// it no menu.
	if (menuEntries.length === 0) return item;
	return (
		<ContextMenu>
			<ContextMenuTrigger render={item} />
			<WorkbenchActionContextMenuContent entries={menuEntries} />
		</ContextMenu>
	);
}
