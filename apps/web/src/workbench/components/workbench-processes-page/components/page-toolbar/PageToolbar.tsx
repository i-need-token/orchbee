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
import { PageSwitch } from '../../../page-switch/PageSwitch';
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
	const placeholder = intl.formatMessage(
		view === 'ports' ? processesPageMessages.filterPorts : processesPageMessages.filterProcesses,
	);
	const clear = intl.formatMessage(processesPageMessages.filterClear);
	return (
		<div className={styles['root']} data-slot='processes-page-toolbar'>
			<PageSwitch
				choices={[
					{ label: intl.formatMessage(processesPageMessages.categoryPorts), value: 'ports' },
					{
						label: intl.formatMessage(processesPageMessages.categoryProcesses),
						value: 'processes',
					},
				]}
				label={intl.formatMessage(processesPageMessages.categoryLabel)}
				value={view}
				onChoose={onTurn}
			/>
			<InputGroup className={styles['field']} size='xs'>
				<InputGroupAddon>
					<ProductIcon name='search' />
				</InputGroupAddon>
				<InputGroupInput
					aria-label={placeholder}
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
					<InputGroupAddon align='inline-end'>
						<Tooltip>
							<TooltipTrigger
								render={
									<InputGroupButton
										aria-label={clear}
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
