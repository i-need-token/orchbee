import type * as React from 'react';

import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { PageTerminal } from '../../../../model/pageTerminals';
import type { RowNote } from '../../../../model/row-notes';
import { CutText } from '../../../cut-text/CutText';
import { RowEnd, type RowTools } from '../../../row-end/RowEnd';
import { RowTerminal } from '../../../row-terminal/RowTerminal';
import styles from './PortRow.module.css';

interface PortRowProps {
	/** What more the row says of its program: what was typed, or what else the port is held for. */
	readonly detail: string;
	/** What stands at the row's end at rest. */
	readonly end: React.ReactNode;
	readonly mark: WorkbenchMachineMark | null;
	readonly narrow: boolean;
	readonly notes: readonly RowNote[];
	/** Goes to the row's terminal. */
	readonly onGo: (terminal: PageTerminal) => void;
	/** Whether a press on the row opens the port. */
	readonly opens: boolean;
	readonly port: number;
	/** Null where there is only the port to name. */
	readonly program: string | null;
	/** Whether this is no service of the person's, which stands back behind those that are. */
	readonly quiet: boolean;
	/** Whether the row says what was there before its machine went out of reach. */
	readonly stale: boolean;
	readonly status: string | null;
	readonly terminal: PageTerminal | null;
	readonly tools: RowTools | null;
}

/**
 * A port with the program that holds it, in columns so that a list of them reads downwards: the port,
 * the program, the terminal it runs in, what was typed there, and how long it has run. What runs in
 * no terminal of the Session says why it holds the port instead. A narrow page writes the terminal
 * below the program.
 */
export function PortRow({
	detail,
	end,
	mark,
	narrow,
	notes,
	onGo,
	opens,
	port,
	program,
	quiet,
	stale,
	status,
	terminal,
	tools,
}: PortRowProps): React.ReactNode {
	return (
		<div
			className={styles['root']}
			data-narrow={narrow ? '' : undefined}
			data-two-lines={narrow && terminal !== null ? '' : undefined}
			data-opens={opens ? '' : undefined}
			data-quiet={quiet ? '' : undefined}
			data-stale={stale ? '' : undefined}
		>
			<span className={styles['port']}>{port}</span>
			<span className={styles['program']}>
				{program === null ? null : <CutText text={program} />}
				{mark === null ? null : <WorkbenchMachineMarkText mark={mark} />}
			</span>
			{terminal === null ? null : (
				<span className={styles['terminal']} data-alone={detail === '' ? '' : undefined}>
					<RowTerminal terminal={terminal} onGo={onGo} />
				</span>
			)}
			{terminal !== null && detail === '' ? null : (
				<span className={styles['detail']} data-alone={terminal === null ? '' : undefined}>
					<CutText text={detail} />
				</span>
			)}
			<RowEnd status={status} tools={tools}>
				{end}
			</RowEnd>
			{notes.map(({ problem, text }) => (
				<span key={text} className={styles['note']} data-problem={problem ? '' : undefined}>
					<CutText text={text} />
				</span>
			))}
		</div>
	);
}
