import { useMemoizedFn } from '@orchbee/foundation/react';
import { Checkbox } from '@orchbee/ui/components';
import { memo, useId, useState, type KeyboardEvent, type ReactNode } from 'react';

import type {
	GraphCheckRow,
	GraphDialogBlock,
} from '../../../../../../operations/types/graph-dialog';
import styles from './GraphDialogChecklist.module.css';

interface GraphDialogChecklistProps {
	readonly block: Extract<GraphDialogBlock, { kind: 'checklist' }>;
}

interface ChecklistRowProps extends GraphCheckRow {
	/** The part of the dialog that starts here; none on any row but the one the keys go to. */
	readonly field: string | undefined;
	readonly onCheck: (id: string, checked: boolean) => void;
	readonly onFocus: (id: string) => void;
}

/** From this many rows on the list scrolls within the dialog, instead of the dialog as a whole. */
const LONG = 4;
/** Stands for the box that checks all rows, which no row's ID is. */
const ALL = '';

/** What a dialog finds out while it is open changes one row at a time, so only that one is drawn. */
const ChecklistRow = memo(function ChecklistRow({
	busy,
	checked,
	detail,
	disabled,
	field,
	id,
	label,
	onCheck,
	onFocus,
	time,
	tone,
}: ChecklistRowProps): ReactNode {
	const name = useId();
	const note = useId();
	return (
		<li>
			<label className={styles['row']} data-disabled={disabled}>
				<Checkbox
					aria-describedby={note}
					aria-labelledby={name}
					checked={checked}
					data-dialog-field={field}
					disabled={disabled}
					// A row that has to stay is gone to as well, for its reason.
					tabIndex={field === undefined ? -1 : 0}
					onCheckedChange={(next) => onCheck(id, next)}
					onFocus={() => onFocus(id)}
				/>
				<span className={styles['name']} id={name}>
					{label}
				</span>
				<span className={styles['time']}>{time}</span>
				<span className={styles['detail']} data-tone={busy ? 'busy' : tone} id={note}>
					{detail}
				</span>
			</label>
		</li>
	);
});

/**
 * Things to choose any number of, with what choosing each one means. The arrow keys go through them,
 * and Space checks the one that has the keys.
 */
export function GraphDialogChecklist({
	block: { all, id: block, label, onCheck, rows },
}: GraphDialogChecklistProps): ReactNode {
	const open = rows.filter(({ disabled }) => !disabled);
	const checked = open.filter((row) => row.checked).length;
	const [at, setAt] = useState<string | null>(null);
	const known = at === ALL || rows.some(({ id }) => id === at);
	const stop = known ? at : (open[0]?.id ?? null);
	const check = useMemoizedFn((id: string, next: boolean) => onCheck([id], next));

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		const boxes = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="checkbox"]')];
		const now = boxes.findIndex((box) => box === event.target);
		const places = new Map([
			['ArrowDown', now + 1],
			['ArrowUp', now - 1],
			['End', boxes.length - 1],
			['Home', 0],
		]);
		const next = places.get(event.key);
		// On a row that has to stay, Space would scroll the list.
		if (next !== undefined || event.key === ' ') event.preventDefault();
		const box = next === undefined ? undefined : boxes[next];
		if (box === undefined) return;
		box.focus({ preventScroll: true });
		(box.closest('li') ?? box).scrollIntoView({ block: 'nearest' });
	};

	return (
		<div
			aria-label={label}
			className={styles['root']}
			data-long={rows.length >= LONG}
			role='group'
			onKeyDown={onKeyDown}
		>
			{open.length < 2 ? null : (
				<label className={styles['all']}>
					<Checkbox
						checked={checked === open.length}
						indeterminate={checked > 0 && checked < open.length}
						tabIndex={stop === ALL ? 0 : -1}
						onCheckedChange={(next) =>
							onCheck(
								open.map(({ id }) => id),
								next,
							)
						}
						onFocus={() => setAt(ALL)}
					/>
					{all}
				</label>
			)}
			<ul className={styles['rows']}>
				{rows.map((row) => (
					<ChecklistRow
						busy={row.busy}
						checked={row.checked}
						detail={row.detail}
						disabled={row.disabled}
						field={row.id === stop ? block : undefined}
						id={row.id}
						key={row.id}
						label={row.label}
						time={row.time}
						tone={row.tone}
						onCheck={check}
						onFocus={setAt}
					/>
				))}
			</ul>
		</div>
	);
}
