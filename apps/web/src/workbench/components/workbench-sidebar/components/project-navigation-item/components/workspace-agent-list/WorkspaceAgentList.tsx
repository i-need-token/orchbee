import {
	ContextMenu,
	ContextMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { useId, type MouseEvent, type ReactNode } from 'react';

import { hasAgentProductMark } from '../../../../../../../agent-provider-icon';
import { AgentProviderMark } from '../../../../../../../agent-provider-mark';
import { WorkbenchAgentStateGlyph } from '../../../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type {
	WorkbenchMainAgentRowView,
	WorkbenchWorkspaceAgentOverviewView,
	WorkbenchWorkspaceAgentRowView,
	WorkbenchWorkspaceTerminalRowView,
} from '../../../../../../types/workbench-agent-overview';
import type { WorkbenchActionMenuEntry } from '../../../../../../types/workbench-action-menu';
import {
	buildWorkbenchAgentRowMenu,
	workbenchAgentRowMachineEntry,
	workbenchAgentRowMenuSubject,
	type WorkbenchAgentRowMenuEntry,
	type WorkbenchAgentRowMenuHandlers,
} from '../../../../../../utils/workbench-agent-row-menu';
import { WorkbenchActionContextMenuContent } from '../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import type { WorkbenchProjectNavigationMessages } from '../../../../types/workbench-sidebar-types';
import { SidebarTruncationTooltip } from '../../../sidebar-truncation-tooltip/SidebarTruncationTooltip';
import { WorkspaceAgentStatusLine } from '../workspace-agent-status-line/WorkspaceAgentStatusLine';
import styles from './WorkspaceAgentList.module.css';

/** Opens a row's terminal; a main terminal that runs no Agent opens without the Agent check. */
type WorkspaceAgentNavigate = (presentationId: TerminalPresentationId, terminal: boolean) => void;

interface WorkspaceAgentListProps {
	readonly acknowledgeAgentCompletion?:
		| ((presentationId: TerminalPresentationId) => void)
		| undefined;
	/** The machine each row names after its title, by Presentation ID, where one does. */
	readonly marks: Readonly<Record<string, WorkbenchMachineMark>> | undefined;
	readonly menuHandlers: WorkbenchAgentRowMenuHandlers;
	readonly messages: WorkbenchProjectNavigationMessages;
	readonly navigate: WorkspaceAgentNavigate;
	readonly overview: WorkbenchWorkspaceAgentOverviewView;
	readonly toggleMainAgentRow: (panelId: string) => void;
}

type ListEntry =
	| { readonly kind: 'main'; readonly row: WorkbenchMainAgentRowView }
	| { readonly kind: 'agent' | 'sub-agent'; readonly row: WorkbenchWorkspaceAgentRowView };

/**
 * The rows beneath a Workspace. Each Panel that holds an Agent has a main Agent row, in canonical
 * Tab and Panel order, that names its main terminal as an Agent row does, or by the terminal icon and
 * name where it runs no Agent. A row with sub-Agents starts folded: its glyph turns into a disclosure
 * arrow under the pointer or focus, and folded, a status line under it lists its sub-Agents' states
 * and the row carries their unread dot. Unfolded, its sub-Agent rows follow one level deeper. A
 * Workspace in simple mode shows its one main Agent row on the Workspace row, so only its sub-Agent
 * rows follow, at the main rows' level.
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
	const entries: readonly ListEntry[] = overview.simple
		? (overview.mainRows[0]?.subRows ?? []).map((row) => ({ kind: 'agent', row }))
		: overview.mainRows.flatMap((row): ListEntry[] => [
				{ kind: 'main', row },
				...(row.expanded
					? row.subRows.map((sub): ListEntry => ({ kind: 'sub-agent', row: sub }))
					: []),
			]);
	return (
		<ul className={styles['list']} data-slot='workbench-sidebar-workspace-agents'>
			{entries.map((entry, index) => {
				const first = index === 0;
				const last = index === entries.length - 1;
				if (entry.kind !== 'main') {
					const { row } = entry;
					return (
						<WorkspaceAgentRow
							key={row.presentationId}
							acknowledgeAgentCompletion={acknowledgeAgentCompletion}
							first={first}
							last={last}
							markPrefix={markPrefix}
							navigate={navigate}
							accessibleLabel={
								row.unreadLabel === undefined
									? row.accessibleLabel
									: `${row.accessibleLabel} · ${row.unreadLabel}`
							}
							current={row.current}
							level={entry.kind}
							machine={marks?.[row.presentationId]}
							machineMenu={workbenchAgentRowMachineEntry(
								workbenchAgentRowMenuSubject(row),
								menuHandlers.machineMenu,
							)}
							menuEntries={buildWorkbenchAgentRowMenu(
								workbenchAgentRowMenuSubject(row),
								messages,
								menuHandlers,
							)}
							row={row}
							unreadLabel={row.unreadLabel}
						/>
					);
				}
				const { row } = entry;
				const folded = row.subRows.length > 0 && !row.expanded;
				return (
					<WorkspaceAgentRow
						key={row.panelId}
						acknowledgeAgentCompletion={acknowledgeAgentCompletion}
						first={first}
						last={last}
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
						machineMenu={workbenchAgentRowMachineEntry(
							workbenchAgentRowMenuSubject(row.main),
							menuHandlers.machineMenu,
						)}
						menuEntries={buildWorkbenchAgentRowMenu(
							workbenchAgentRowMenuSubject(row.main),
							messages,
							menuHandlers,
						)}
						row={row.main}
						statusLine={
							folded ? (
								<WorkspaceAgentStatusLine
									glyphs={row.subGlyphs}
									navigate={(glyph) => navigate(glyph.presentationId, glyph.kind === 'terminal')}
								/>
							) : undefined
						}
						unreadLabel={
							(row.main.kind === 'agent' ? row.main.unreadLabel : undefined) ??
							(folded ? row.subUnreadLabel : undefined)
						}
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
	readonly current: boolean;
	readonly first: boolean;
	/** The disclosure a main Agent row with sub-Agents shows in its glyph's place. */
	readonly fold?:
		| { readonly expanded: boolean; readonly label: string; readonly toggle: () => void }
		| undefined;
	readonly last: boolean;
	/** A main Agent row, or a sub-Agent row in simple mode, sits one level in; a sub-Agent row two. */
	readonly level: 'agent' | 'sub-agent';
	/** The machine its terminal runs on, where that differs from the level above it. */
	readonly machine: WorkbenchMachineMark | undefined;
	/** The Change machine entry of its menu, which a press on its machine mark opens. */
	readonly machineMenu: WorkbenchActionMenuEntry | undefined;
	readonly markPrefix: string;
	readonly menuEntries: readonly WorkbenchAgentRowMenuEntry[];
	readonly navigate: WorkspaceAgentNavigate;
	readonly row: WorkbenchWorkspaceAgentRowView | WorkbenchWorkspaceTerminalRowView;
	/** A folded main Agent row's sub-Agents' states, beneath its line. */
	readonly statusLine?: ReactNode;
	readonly unreadLabel: string | undefined;
}

/**
 * One row, as in the TUI: the state glyph, or the terminal icon, the title, the machine it runs on
 * where that differs from the level above it, the unread dot, and the provider's product mark at the
 * row's end, or its name where it has no mark. A press on the machine mark opens the row's Change
 * machine list beneath it, where its menu offers one. The current row takes the current fill across its
 * whole width, as the Workspace above it does. The glyph names its state under the pointer, with why
 * a confirmation waits where one does, the product mark names its product, and the dot says Unread. A double-click on a finished Agent marks its turn as seen, as typing into it
 * does, where the Server takes that. A right-click opens the row's menu, where it has one.
 */
function WorkspaceAgentRow({
	accessibleLabel,
	acknowledgeAgentCompletion,
	current,
	first,
	fold,
	last,
	level,
	machine,
	machineMenu,
	markPrefix,
	menuEntries,
	navigate,
	row,
	statusLine,
	unreadLabel,
}: WorkspaceAgentRowProps): ReactNode {
	const agent = row.kind === 'agent' ? row : null;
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
	const marked = agent !== null && provider !== null && hasAgentProductMark(agent.providerId);
	// Portaled tooltips and menus are not inside the row, so only a click within it opens the terminal.
	const within = (event: MouseEvent<HTMLLIElement>) =>
		event.target instanceof Node && event.currentTarget.contains(event.target);
	const open = (event: MouseEvent<HTMLLIElement>) => {
		if (within(event)) navigate(row.presentationId, agent === null);
	};
	const acknowledge = (event: MouseEvent<HTMLLIElement>) => {
		if (agent?.finished === true && within(event)) acknowledgeAgentCompletion?.(row.presentationId);
	};
	const glyph =
		agent === null ? (
			<span className={styles['glyph']}>
				<ProductIcon name='terminal' />
			</span>
		) : (
			<Tooltip>
				<TooltipTrigger render={<span className={styles['glyph']} />}>
					<WorkbenchAgentStateGlyph status={agent.status} />
				</TooltipTrigger>
				<TooltipContent side='bottom'>{agent.statusReason ?? agent.status.status}</TooltipContent>
			</Tooltip>
		);
	const content = (
		<>
			<button
				aria-current={current ? 'true' : undefined}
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
					<Tooltip>
						<TooltipTrigger
							render={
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
								/>
							}
						>
							<span className={styles['foldIcon']} data-open={fold.expanded || undefined}>
								<ProductIcon name='chevron-right' size='disclosure' />
							</span>
						</TooltipTrigger>
						<TooltipContent side='bottom'>{fold.label}</TooltipContent>
					</Tooltip>
				</span>
			)}
			<SidebarTruncationTooltip
				content={[
					machine === undefined ? title : `${title} @${machine.name}`,
					...(provider === null ? [] : [provider]),
				].join(' · ')}
				render={<span className={styles['text']} />}
			>
				<span className={styles['title']}>{title}</span>
				{machine === undefined ? null : (
					<WorkbenchMachineMarkText besideGlyph mark={machine} menu={machineMenu} />
				)}
				{provider === null || marked ? null : (
					<span className={styles['provider']}>{provider}</span>
				)}
			</SidebarTruncationTooltip>
			<span className={styles['end']}>
				{unreadLabel === undefined ? null : (
					<Tooltip>
						<TooltipTrigger render={<span className={styles['unread']} />}>
							<span className={styles['dot']} />
						</TooltipTrigger>
						<TooltipContent side='bottom'>{unreadLabel}</TooltipContent>
					</Tooltip>
				)}
				{marked ? (
					<Tooltip>
						<TooltipTrigger render={<span className={styles['mark']} />}>
							<AgentProviderMark
								gradientPrefix={`${markPrefix}-${row.presentationId}`}
								providerId={agent.providerId}
							/>
						</TooltipTrigger>
						<TooltipContent side='bottom'>{provider}</TooltipContent>
					</Tooltip>
				) : null}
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
			data-last={last || undefined}
			data-level={level}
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
