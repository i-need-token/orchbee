import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { SearchResultsLayout } from '../../types/search-tree-item';
import styles from './SearchHeader.module.css';

interface SearchHeaderProps {
	/** Whether a row shows expanded, when Collapse All shows in place of Expand All. */
	readonly canCollapse: boolean;
	/** Whether a box or the results hold anything for Clear Search Results to clear. */
	readonly canClear: boolean;
	/** Whether the search box holds text for Refresh to search again. */
	readonly canRefresh: boolean;
	/** Whether results show, which Collapse All and Expand All act on. */
	readonly hasResults: boolean;
	/** How the results show, which its button changes. */
	readonly layout: SearchResultsLayout;
	readonly onCancel: () => void;
	readonly onClear: () => void;
	readonly onCollapseAll: () => void;
	readonly onExpandAll: () => void;
	readonly onLayoutToggle: () => void;
	readonly onOpenEditor: () => void;
	readonly onRefresh: () => void;
	/** The search has run for two seconds, when Cancel Search takes Refresh's place. */
	readonly slow: boolean;
}

interface SearchHeaderToolProps {
	readonly disabled: boolean;
	readonly icon: ProductIconName;
	readonly label: string;
	readonly onPress: () => void;
}

function SearchHeaderTool({ disabled, icon, label, onPress }: SearchHeaderToolProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-label={label}
						className={styles['tool']}
						disabled={disabled}
						type='button'
						onClick={onPress}
					/>
				}
			>
				<ProductIcon name={icon} size='section-action' />
			</TooltipTrigger>
			<TooltipContent side='bottom'>{label}</TooltipContent>
		</Tooltip>
	);
}

/**
 * The Search view's title, which VS Code merges into its container's, and its title Actions in
 * VS Code's order: Cancel Search while a search is slow, else Refresh; Clear Search Results; Open New
 * Search Editor; View as Tree over the list of results, and View as List over their tree, each with the
 * icon of the layout its press gives; and Collapse All while a row shows expanded, else Expand All.
 */
export function SearchHeader({
	canCollapse,
	canClear,
	canRefresh,
	hasResults,
	layout,
	onCancel,
	onClear,
	onCollapseAll,
	onExpandAll,
	onLayoutToggle,
	onOpenEditor,
	onRefresh,
	slow,
}: SearchHeaderProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			<h2 className={styles['title']}>{intl.formatMessage(fileSearchMessages.viewTitle)}</h2>
			<div className={styles['tools']}>
				{slow ? (
					<SearchHeaderTool
						disabled={false}
						icon='search-stop'
						label={intl.formatMessage(fileSearchMessages.viewCancel)}
						onPress={onCancel}
					/>
				) : (
					<SearchHeaderTool
						disabled={!canRefresh}
						icon='refresh'
						label={intl.formatMessage(fileSearchMessages.viewRefresh)}
						onPress={onRefresh}
					/>
				)}
				<SearchHeaderTool
					disabled={!canClear}
					icon='clear-all'
					label={intl.formatMessage(fileSearchMessages.viewClear)}
					onPress={onClear}
				/>
				<SearchHeaderTool
					disabled={false}
					icon='new-file'
					label={intl.formatMessage(fileSearchMessages.editorOpenNew)}
					onPress={onOpenEditor}
				/>
				<SearchHeaderTool
					disabled={!hasResults}
					icon={layout === 'tree' ? 'list-flat' : 'list-tree'}
					label={intl.formatMessage(
						layout === 'tree' ? fileSearchMessages.viewAsList : fileSearchMessages.viewAsTree,
					)}
					onPress={onLayoutToggle}
				/>
				{canCollapse ? (
					<SearchHeaderTool
						disabled={!hasResults}
						icon='collapse-all'
						label={intl.formatMessage(fileSearchMessages.viewCollapseAll)}
						onPress={onCollapseAll}
					/>
				) : (
					<SearchHeaderTool
						disabled={!hasResults}
						icon='expand-all'
						label={intl.formatMessage(fileSearchMessages.viewExpandAll)}
						onPress={onExpandAll}
					/>
				)}
			</div>
		</div>
	);
}
