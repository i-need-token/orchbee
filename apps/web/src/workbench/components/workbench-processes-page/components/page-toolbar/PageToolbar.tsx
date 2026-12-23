import { processesPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchProcessesView } from '../../../../types/workbench-processes';
import styles from './PageToolbar.module.css';

interface PageToolbarProps {
	/** What the filter of the shown category holds. */
	readonly filter: string;
	/** Moves the keyboard from the filter into the list. */
	readonly onEnterList: () => void;
	readonly onFilter: (filter: string) => void;
	readonly onTurn: (view: WorkbenchProcessesView) => void;
	readonly view: WorkbenchProcessesView;
}

/** The page's two categories side by side with the shown one filled, and the filter of its list. */
export function PageToolbar({
	filter,
	onEnterList,
	onFilter,
	onTurn,
	view,
}: PageToolbarProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const input = React.useRef<HTMLInputElement>(null);
	const categories = [
		{ label: intl.formatMessage(processesPageMessages.categoryPorts), view: 'ports' },
		{ label: intl.formatMessage(processesPageMessages.categoryProcesses), view: 'processes' },
	] as const;
	const placeholder = intl.formatMessage(
		view === 'ports' ? processesPageMessages.filterPorts : processesPageMessages.filterProcesses,
	);
	const clear = intl.formatMessage(processesPageMessages.filterClear);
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
			<InputGroup className={styles['field']}>
				<InputGroupAddon className={styles['lead']}>
					<ProductIcon name='search' />
				</InputGroupAddon>
				<InputGroupInput
					aria-label={placeholder}
					className={styles['filter']}
					placeholder={placeholder}
					ref={input}
					spellCheck={false}
					type='text'
					value={filter}
					onChange={(event) => onFilter(event.currentTarget.value)}
					onKeyDown={(event) => {
						const leaves = event.key === 'ArrowDown';
						if (!leaves && (event.key !== 'Escape' || filter === '')) return;
						event.preventDefault();
						event.stopPropagation();
						if (leaves) onEnterList();
						else onFilter('');
					}}
				/>
				{filter === '' ? null : (
					<InputGroupAddon align='inline-end' className={styles['trail']}>
						<Tooltip>
							<TooltipTrigger
								render={
									<InputGroupButton
										aria-label={clear}
										className={styles['clear']}
										size='icon-xs'
										onClick={() => {
											onFilter('');
											input.current?.focus({ preventScroll: true });
										}}
									/>
								}
							>
								<ProductIcon name='close' />
							</TooltipTrigger>
							<TooltipContent side='bottom'>{clear}</TooltipContent>
						</Tooltip>
					</InputGroupAddon>
				)}
			</InputGroup>
		</div>
	);
}
