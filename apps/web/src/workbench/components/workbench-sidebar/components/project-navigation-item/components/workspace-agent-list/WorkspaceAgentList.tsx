import { ContextMenu, ContextMenuTrigger, ProductIcon } from '@orchbee/ui/components';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { useId, useState, type MouseEvent, type ReactNode } from 'react';

import { AgentProviderIcon, hasAgentProductMark } from '../../../../../../../agent-provider-icon';
import { AgentStateGlyph } from '../../../../../../../agent-state-glyph';
import { WorkbenchRunningClock } from '../../../../../../model/WorkbenchRunningClock';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type {
	WorkbenchMainAgentRowView,
	WorkbenchWorkspaceAgentOverviewView,
	WorkbenchWorkspaceAgentRowView,
	WorkbenchWorkspaceTerminalRowView,
} from '../../../../../../types/workbench-agent-overview';
import {
	buildWorkbenchAgentRowMenu,
	workbenchAgentRowMenuSubject,
	type WorkbenchAgentRowMenuEntry,
	type WorkbenchAgentRowMenuHandlers,
} from '../../../../../../utils/workbench-agent-row-menu';
import { WorkbenchActionContextMenuContent } from '../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import type { WorkbenchProjectNavigationMessages } from '../../../../types/workbench-sidebar-types';
import { SidebarTruncationTooltip } from '../../../sidebar-truncation-tooltip/SidebarTruncationTooltip';
import { WorkspaceAgentStatusLine } from '../workspace-agent-status-line/WorkspaceAgentStatusLine';
import { WorkspaceAgentTime } from '../workspace-agent-time/WorkspaceAgentTime';
import styles from './WorkspaceAgentList.module.css';

/**
 * How often the rows' times move on. A time is said in whole minutes at the least, so it may show
 * this much late and the list still does nothing between two ticks.
 */
const TIME_TICK_MILLISECONDS = 20_000;

/** Opens a row's terminal; a main terminal that runs no Agent opens without the Agent check. */
type WorkspaceAgentNavigate = (presentationId: TerminalPresentationId, terminal: boolean) => void;

interface WorkspaceAgentListProps {
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	/** The machine each row names at its end, by Presentation ID, where one does. */
	readonly marks: Readonly<Record<string, WorkbenchMachineMark>> | undefined;
	readonly menuHandlers: WorkbenchAgentRowMenuHandlers;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly navigate: WorkspaceAgentNavigate;
	readonly overview: WorkbenchWorkspaceAgentOverviewView;
	readonly toggleMainAgentRow: (panelId: string) => void;
}

type ListEntry =
	| { readonly kind: 'main'; readonly row: WorkbenchMainAgentRowView }
	| { readonly kind: 'sub-agent'; readonly row: WorkbenchWorkspaceAgentRowView };

/**
 * The rows beneath a Workspace. Each Panel that holds an Agent has a main Agent row, in canonical
 * Tab and Panel order, that names its main terminal as an Agent row does, or by the terminal icon and
 * name where it runs no Agent. A row with sub-Agents starts folded: its glyph turns into a disclosure
 * arrow under the pointer or focus, and folded, a status line under it lists its sub-Agents' states.
 * Unfolded, its sub-Agent rows follow one level deeper. The rows' times count to one clock, which
 * runs only while a row shows a time.
 */
export function WorkspaceAgentList({
	acknowledgeAgentCompletion,
	marks,
	menuHandlers,
	messages,
	navigate,
	overview,
	toggleMainAgentRow,
}: WorkspaceAgentListProps): ReactNode {
	const markPrefix = useId();
	const [clock] = useState(() => {
		const made = new WorkbenchRunningClock(TIME_TICK_MILLISECONDS);
		made.show(true);
		return made;
	});
	const entries: readonly ListEntry[] = overview.mainRows.flatMap((row): ListEntry[] => [
		{ kind: 'main', row },
		...(row.expanded ? row.subRows.map((sub): ListEntry => ({ kind: 'sub-agent', row: sub })) : []),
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
							markPrefix={markPrefix}
							navigate={navigate}
							accessibleLabel={row.accessibleLabel}
							current={row.current}
							level={entry.kind}
							machine={marks?.[row.presentationId]}
							menuEntries={buildWorkbenchAgentRowMenu(
								workbenchAgentRowMenuSubject(row),
								messages,
								menuHandlers,
							)}
							row={row}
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
						markPrefix={markPrefix}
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
						machine={marks?.[row.main.presentationId]}
						menuEntries={buildWorkbenchAgentRowMenu(
							workbenchAgentRowMenuSubject(row.main),
							messages,
							menuHandlers,
						)}
						row={row.main}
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
	/** The machine its terminal runs on, where that differs from the level above it. */
	readonly machine: WorkbenchMachineMark | undefined;
	/** Whether a main Agent row follows below, so the Workspace's line runs on past this row. */
	readonly mainRowFollows: boolean;
	readonly markPrefix: string;
	readonly menuEntries: readonly WorkbenchAgentRowMenuEntry[];
	readonly navigate: WorkspaceAgentNavigate;
	readonly row: WorkbenchWorkspaceAgentRowView | WorkbenchWorkspaceTerminalRowView;
	/** A folded main Agent row's sub-Agents' states, beneath its line. */
	readonly statusLine?: ReactNode;
}

/**
 * One row: its sign, the state's hexagon with the provider's product mark at its lower end corner,
 * or the terminal icon, then the title, and at the row's end the machine it runs on where that
 * differs from the level above it, as `@` alone until the row is current, under the pointer or
 * focused, so the title keeps the row's width. Last of all stands how long the row's state has
 * lasted, in its largest whole unit and only from the first minute on: how long the Agent has
 * worked or waited for the person, or how long ago it finished or failed; an Agent at rest has
 * none. The rows' times end at one edge, so they read as a column, and the row's control is
 * described by the time in words. The product mark shows whether its Agent sets a
 * title or not, in the primary text color on every row, and the hexagon keeps its state's color
 * whatever the row's state; a row without a product mark keeps the sign's room, so the titles line
 * up down the Sidebar. A product without a mark is named after the title instead, unless the title
 * is that name already. A press anywhere on the row but its fold opens its terminal. The current
 * row takes the current fill across its whole width, as the Workspace above it does. A title the
 * row cuts short shows whole in a tooltip; nothing else on the row has one. A double-click on a
 * finished Agent marks its turn as seen, as typing into it does, where the Server takes that. A
 * right-click opens the row's menu, where it has one.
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
	markPrefix,
	menuEntries,
	navigate,
	row,
	statusLine,
}: WorkspaceAgentRowProps): ReactNode {
	const agent = row.kind === 'agent' ? row : null;
	const since = agent?.since ?? null;
	const timeId = useId();
	let title: string;
	let provider: string | null = null;
	if (agent === null) {
		title = row.kind === 'terminal' ? row.title : '';
	} else if (agent.titleLabel === '') {
		title = agent.agentLabel;
	} else {
		title = agent.titleLabel;
		provider = agent.agentLabel;
	}
	// A product with a mark shows it at the hexagon's corner whether its Agent sets a title or not; an
	// untitled row's title is the product's name already, so the row names the product once.
	const marked = agent !== null && hasAgentProductMark(agent.providerId);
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
				<>
					<span className={styles['state']} data-marked={marked || undefined}>
						<AgentStateGlyph size='sign' status={agent.status} />
					</span>
					{marked ? (
						<span className={styles['mark']}>
							<AgentProviderIcon
								agents={[agent.providerId]}
								gradientPrefix={`${markPrefix}-${row.presentationId}`}
							/>
						</span>
					) : null}
				</>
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
			<SidebarTruncationTooltip
				content={[
					machine === undefined ? title : `${title} @${machine.name}`,
					...(provider === null || marked ? [] : [provider]),
				].join(' · ')}
				render={<span className={styles['text']} />}
			>
				<span className={styles['title']}>{title}</span>
				{provider === null || marked ? null : (
					<span className={styles['provider']}>{provider}</span>
				)}
			</SidebarTruncationTooltip>
			<span className={styles['end']}>
				{machine === undefined ? null : (
					<WorkbenchMachineMarkText besideGlyph folds lineEnd mark={machine} />
				)}
				{since === null ? null : (
					<WorkspaceAgentTime clock={clock} descriptionId={timeId} since={since} />
				)}
			</span>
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
