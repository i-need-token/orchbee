import { processesPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type * as React from 'react';

import type { ProcessesColumn, ProcessesSort } from '../../../../model/process-rows';
import styles from './ProcessesColumns.module.css';

const COLUMNS = [
	{ column: 'name', label: processesPageMessages.columnName },
	{ column: 'processor', label: processesPageMessages.columnProcessor },
	{ column: 'memory', label: processesPageMessages.columnMemory },
	{ column: 'time', label: processesPageMessages.columnTime },
] as const;

interface ProcessesColumnsProps {
	readonly narrow: boolean;
	readonly onSort: (column: ProcessesColumn) => void;
	readonly sort: ProcessesSort;
}

/** The names of the processes' columns, each of which sorts them, and again the other way round. */
export function ProcessesColumns({ narrow, onSort, sort }: ProcessesColumnsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']} data-narrow={narrow ? '' : undefined}>
			{COLUMNS.map(({ column, label }) => {
				const sorted = column === sort.column;
				return (
					<button
						key={column}
						aria-pressed={sorted}
						className={styles['column']}
						data-column={column}
						type='button'
						onClick={() => onSort(column)}
					>
						{intl.formatMessage(label)}
						{sorted ? (
							<ProductIcon name={sort.descending ? 'arrow-down' : 'arrow-up'} size='disclosure' />
						) : null}
					</button>
				);
			})}
		</div>
	);
}
