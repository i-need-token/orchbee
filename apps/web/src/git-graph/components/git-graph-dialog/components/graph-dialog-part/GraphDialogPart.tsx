import {
	Checkbox,
	Field,
	FieldLabel,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@orchbee/ui/components';
import { useId, type ReactNode } from 'react';

import type { GraphDialogBlock } from '../../../../operations/types/graph-dialog';
import { GraphDialogChecklist } from './components/graph-dialog-checklist/GraphDialogChecklist';
import { GraphDialogList } from './components/graph-dialog-list/GraphDialogList';
import { GraphDialogPlan } from './components/graph-dialog-plan/GraphDialogPlan';
import { GraphDialogPositions } from './components/graph-dialog-positions/GraphDialogPositions';
import { GraphDialogText } from './components/graph-dialog-text/GraphDialogText';
import { GraphDialogWays } from './components/graph-dialog-ways/GraphDialogWays';
import styles from './GraphDialogPart.module.css';

interface BlockProps<Kind extends GraphDialogBlock['kind']> {
	readonly block: Extract<GraphDialogBlock, { kind: Kind }>;
}

interface GraphDialogPartProps {
	/** Whether the person went on once, so that what is missing is said. */
	readonly attempted: boolean;
	readonly block: GraphDialogBlock;
}

function Check({ block: { checked, hint, label, onChange } }: BlockProps<'check'>): ReactNode {
	const hintId = useId();
	return (
		<div className={styles['check']}>
			<label className={styles['label']}>
				<Checkbox
					aria-describedby={hint === undefined ? undefined : hintId}
					checked={checked}
					onCheckedChange={(next) => onChange(next)}
				/>
				{label}
			</label>
			{hint === undefined ? null : (
				<p className={styles['hint']} id={hintId}>
					{hint}
				</p>
			)}
		</div>
	);
}

function Choice({ block: { label, onChange, options, value } }: BlockProps<'choice'>): ReactNode {
	const id = useId();
	return (
		<Field>
			<FieldLabel className={styles['name']} htmlFor={id}>
				{label}
			</FieldLabel>
			<Select
				items={options}
				value={value}
				onValueChange={(next) => {
					if (next !== null && next !== value) onChange(next);
				}}
			>
				<SelectTrigger className={styles['trigger']} id={id}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent align='start'>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</Field>
	);
}

/** One part of a dialog; what is found out while it is open replaces it in place, and is read out. */
export function GraphDialogPart({ attempted, block }: GraphDialogPartProps): ReactNode {
	switch (block.kind) {
		case 'check':
			return <Check block={block} />;
		case 'checklist':
			return <GraphDialogChecklist block={block} />;
		case 'choice':
			return <Choice block={block} />;
		case 'commits':
		case 'note':
		case 'files':
			return (
				<div aria-live='polite' className={styles['said']}>
					{block.kind === 'note' ? (
						<p className={styles['note']} data-tone={block.busy === true ? 'busy' : block.tone}>
							{block.text}
						</p>
					) : (
						<GraphDialogList block={block} />
					)}
				</div>
			);
		case 'plan':
			return <GraphDialogPlan block={block} />;
		case 'positions':
			return <GraphDialogPositions block={block} />;
		case 'text':
			return <GraphDialogText attempted={attempted} block={block} />;
		case 'ways':
			return <GraphDialogWays block={block} />;
	}
}
