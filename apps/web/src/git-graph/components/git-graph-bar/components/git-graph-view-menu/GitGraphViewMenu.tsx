import { gitGraphMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	ProductIcon,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GraphColumns } from '../../../../model/graph-columns';
import type { GraphOrder, GraphViewOptions } from '../../../../model/graph-view-options';
import type { GraphColumnChoice } from '../../../../utils/columnChoices';
import { GitGraphTool } from '../../../git-graph-tool/GitGraphTool';
import styles from './GitGraphViewMenu.module.css';

interface GitGraphViewMenuProps {
	/** The columns beside the message, as a right-click on their headings lists them too. */
	readonly columns: readonly GraphColumnChoice[];
	/** What the repository's main branch is called; null where none can be told. */
	readonly main: string | null;
	readonly onChange: (change: Partial<GraphViewOptions>) => void;
	readonly onColumns: (change: Partial<GraphColumns>) => void;
	/** Reads the history again; null where the bar has a button for it. */
	readonly onRefresh: (() => void) | null;
	readonly options: GraphViewOptions;
}

const SHOWN: readonly {
	readonly label: MessageDescriptor;
	readonly option: 'remotes' | 'stashes' | 'tags' | 'worktrees';
}[] = [
	{ label: gitGraphMessages.viewRemotes, option: 'remotes' },
	{ label: gitGraphMessages.viewTags, option: 'tags' },
	{ label: gitGraphMessages.viewStashes, option: 'stashes' },
	{ label: gitGraphMessages.viewWorktrees, option: 'worktrees' },
];
const ORDERS: readonly { readonly label: MessageDescriptor; readonly order: GraphOrder }[] = [
	{ label: gitGraphMessages.viewByBranch, order: 'topological' },
	{ label: gitGraphMessages.viewByDate, order: 'date' },
];

/**
 * What the graph shows besides branches, what narrows down its commits, how they are sorted, and
 * which columns stand beside the message.
 */
export function GitGraphViewMenu({
	columns,
	main,
	onChange,
	onColumns,
	onRefresh,
	options,
}: GitGraphViewMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<DropdownMenu>
			<GitGraphTool
				icon='ellipsis'
				label={intl.formatMessage(gitGraphMessages.viewMenu)}
				opensMenu
			/>
			<DropdownMenuContent align='end' className={styles['menu']}>
				<DropdownMenuGroup>
					<DropdownMenuLabel inset>
						{intl.formatMessage(gitGraphMessages.viewShow)}
					</DropdownMenuLabel>
					{SHOWN.map(({ label, option }) => (
						<DropdownMenuCheckboxItem
							checked={options[option]}
							inset
							key={option}
							onCheckedChange={(checked) => onChange({ [option]: checked })}
						>
							{intl.formatMessage(label)}
						</DropdownMenuCheckboxItem>
					))}
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuLabel inset>
						{intl.formatMessage(gitGraphMessages.viewCommits)}
					</DropdownMenuLabel>
					{main === null ? null : (
						<DropdownMenuCheckboxItem
							checked={options.ownCommits}
							inset
							onCheckedChange={(ownCommits) => onChange({ ownCommits })}
						>
							{intl.formatMessage(gitGraphMessages.viewOwn, { branch: main })}
						</DropdownMenuCheckboxItem>
					)}
					<DropdownMenuCheckboxItem
						checked={options.foldMerges}
						inset
						onCheckedChange={(foldMerges) => onChange({ foldMerges })}
					>
						{intl.formatMessage(gitGraphMessages.viewFold)}
					</DropdownMenuCheckboxItem>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuLabel inset>
						{intl.formatMessage(gitGraphMessages.viewOrder)}
					</DropdownMenuLabel>
					<DropdownMenuRadioGroup value={options.order}>
						{ORDERS.map(({ label, order }) => (
							<DropdownMenuRadioItem
								inset
								key={order}
								value={order}
								onClick={() => onChange({ order })}
							>
								{intl.formatMessage(label)}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuLabel inset>
						{intl.formatMessage(gitGraphMessages.viewColumns)}
					</DropdownMenuLabel>
					{columns.map(({ checked, column, label, note }) => (
						<DropdownMenuCheckboxItem
							checked={checked}
							inset
							key={column}
							onCheckedChange={(shown) => onColumns({ [column]: shown })}
						>
							<span className={styles['label']}>{label}</span>
							{note === undefined ? null : (
								<DropdownMenuShortcut className={styles['note']}>{note}</DropdownMenuShortcut>
							)}
						</DropdownMenuCheckboxItem>
					))}
				</DropdownMenuGroup>
				{onRefresh === null ? null : (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem onClick={onRefresh}>
							<ProductIcon name='refresh' size='menu-leading' />
							{intl.formatMessage(gitGraphMessages.refresh)}
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
