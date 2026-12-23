import { gitGraphOperationsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	ProductIcon,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@orchbee/ui/components';
import { useId, useRef, type ReactNode } from 'react';

import type {
	GraphDialogBlock,
	GraphPlanRow,
} from '../../../../../../operations/types/graph-dialog';
import { shortCommit } from '../../../../../../operations/utils/shortCommit';
import { GraphDialogMessage } from '../graph-dialog-message/GraphDialogMessage';
import styles from './GraphDialogPlan.module.css';
import { usePlanDrag } from './hooks/usePlanDrag';

interface GraphDialogPlanProps {
	readonly block: Extract<GraphDialogBlock, { kind: 'plan' }>;
}

const messages = gitGraphOperationsMessages;

/** What can become of a commit; the ones that lose something come last. */
const ACTIONS = [
	{ message: messages.editKeep, value: 'pick' },
	{ message: messages.editReword, value: 'reword' },
	{ message: messages.editSquash, value: 'squash' },
	{ message: messages.editFixup, value: 'fixup' },
	{ message: messages.editDrop, value: 'drop' },
] as const satisfies readonly { message: unknown; value: GraphPlanRow['action'] }[];

/** From this many commits on the list scrolls within the dialog, instead of the dialog as a whole. */
const LONG = 5;

/**
 * The latest commits of a branch as a list to edit, the newest on top: a drag or the arrow keys on a
 * commit's handle move it, and what becomes of it stands at its end.
 */
export function GraphDialogPlan({
	block: { id: block, label, onAct, onMessage, onMove, rows },
}: GraphDialogPlanProps): ReactNode {
	const intl = useOrchbeeIntl();
	const notes = useId();
	const list = useRef<HTMLOListElement>(null);
	const scroller = useRef<HTMLDivElement>(null);
	usePlanDrag({ commits: rows.map(({ commit }) => commit), list, onMove, scroller });
	const waited = rows.find(({ problem }) => problem !== null) ?? rows[0];
	const actions = ACTIONS.map(({ message, value }) => ({
		label: intl.formatMessage(message),
		value,
	}));
	return (
		<div className={styles['root']} data-long={rows.length >= LONG} ref={scroller}>
			<ol aria-label={label} className={styles['steps']} ref={list}>
				{rows.map(({ action, commit, message, problem, subject }, place) => {
					const short = shortCommit(commit);
					const name =
						subject === null || subject === ''
							? intl.formatMessage(messages.referenceName, { name: short })
							: intl.formatMessage(messages.commitName, { subject });
					const writes = action === 'reword';
					// A message is not missing while it is still read.
					const wrongs = problem !== null && !(writes && message === null);
					const note = wrongs ? `${notes}-${commit}` : undefined;
					// Where the keys go when the dialog waits for something in the list.
					const field = commit === waited?.commit ? block : undefined;
					return (
						<li className={styles['step']} data-action={action} key={commit}>
							<div className={styles['line']}>
								<button
									aria-label={intl.formatMessage(messages.editMove, { name }).trim()}
									className={styles['handle']}
									data-handle=''
									type='button'
									onKeyDown={(event) => {
										const up = event.key === 'ArrowUp';
										if (!up && event.key !== 'ArrowDown') return;
										event.preventDefault();
										const beside = rows[up ? place - 1 : place + 1];
										if (beside === undefined) return;
										onMove(commit, up ? beside.commit : (rows[place + 2]?.commit ?? null));
									}}
								>
									<ProductIcon name='gripper' />
								</button>
								<span className={styles['subject']}>
									{subject === null || subject === '' ? short : subject}
								</span>
								<Select
									items={actions}
									value={action}
									onValueChange={(next) => {
										if (next !== null && next !== action) onAct(commit, next);
									}}
								>
									<SelectTrigger
										aria-describedby={writes ? undefined : note}
										aria-label={intl.formatMessage(messages.editAction, { name }).trim()}
										className={styles['action']}
										data-dialog-field={writes ? undefined : field}
										size='sm'
									>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{actions.map((each) => (
											<SelectItem key={each.value} value={each.value}>
												{each.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							{writes ? (
								<div className={styles['message']}>
									<GraphDialogMessage
										describedBy={note}
										field={field}
										invalid={note !== undefined}
										label={intl.formatMessage(messages.dialogMessage)}
										lines={2}
										value={message}
										onChange={(text) => onMessage(commit, text)}
									/>
								</div>
							) : null}
							{note === undefined ? null : (
								<p className={styles['problem']} id={note} role='alert'>
									{problem}
								</p>
							)}
						</li>
					);
				})}
			</ol>
		</div>
	);
}
