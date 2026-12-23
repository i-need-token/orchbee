import { processesPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import type * as React from 'react';

import type { WorkbenchProcessesView } from '../../../../types/workbench-processes';
import styles from './PageToolbar.module.css';

interface PageToolbarProps {
	/** What the filter of the shown category holds. */
	readonly filter: string;
	readonly onFilter: (filter: string) => void;
	readonly onTurn: (view: WorkbenchProcessesView) => void;
	readonly view: WorkbenchProcessesView;
}

/** The page's two categories side by side with the shown one filled, and the filter of its list. */
export function PageToolbar({ filter, onFilter, onTurn, view }: PageToolbarProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const categories = [
		{ label: intl.formatMessage(processesPageMessages.categoryPorts), view: 'ports' },
		{ label: intl.formatMessage(processesPageMessages.categoryProcesses), view: 'processes' },
	] as const;
	const placeholder = intl.formatMessage(
		view === 'ports' ? processesPageMessages.filterPorts : processesPageMessages.filterProcesses,
	);
	return (
		<div className={styles['root']} data-slot='processes-page-toolbar'>
			<div
				aria-label={intl.formatMessage(processesPageMessages.categoryLabel)}
				className={styles['categories']}
				role='group'
			>
				{categories.map((category) => (
					<button
						key={category.view}
						aria-pressed={category.view === view}
						className={styles['category']}
						type='button'
						onClick={() => onTurn(category.view)}
					>
						{category.label}
					</button>
				))}
			</div>
			<Input
				aria-label={placeholder}
				className={styles['filter']}
				placeholder={placeholder}
				type='search'
				value={filter}
				onChange={(event) => onFilter(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key !== 'Escape' || filter === '') return;
					event.preventDefault();
					event.stopPropagation();
					onFilter('');
				}}
			/>
		</div>
	);
}
