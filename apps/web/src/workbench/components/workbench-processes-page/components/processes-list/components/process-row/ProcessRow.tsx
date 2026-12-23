import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../../../agent-provider-icon';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { RowNote } from '../../../../model/row-notes';
import { CutText } from '../../../cut-text/CutText';
import { RowEnd, type RowTools } from '../../../row-end/RowEnd';
import styles from './ProcessRow.module.css';

interface ProcessRowProps {
	/** What stands last and lighter: what a terminal runs where its title does not say it, or what was typed. */
	readonly detail: string;
	/** What stands at the row's end at rest. */
	readonly end: React.ReactNode;
	/** Whose processes the row sums up, by the Agent's provider or null for none; absent for a process. */
	readonly lead?: { readonly agent: string | null } | undefined;
	readonly mark: WorkbenchMachineMark | null;
	readonly memory: string;
	readonly name: string;
	readonly narrow: boolean;
	readonly notes: readonly RowNote[];
	/** A terminal's Workspace; absent for a process. */
	readonly place?: string | undefined;
	/** The ports a process listens on. */
	readonly ports: readonly number[];
	readonly processor: string;
	readonly stale: boolean;
	readonly status: string | null;
	readonly tools: RowTools;
}

/**
 * A terminal with what all its processes use, or one of them: its name, and in columns what it uses
 * and how long it has run. A narrow page has narrower columns.
 */
export function ProcessRow({
	detail,
	end,
	lead,
	mark,
	memory,
	name,
	narrow,
	notes,
	place,
	ports,
	processor,
	stale,
	status,
	tools,
}: ProcessRowProps): React.ReactNode {
	const gradientPrefix = React.useId();
	let icon: React.ReactNode = null;
	if (lead !== undefined) {
		icon =
			lead.agent === null ? (
				<ProductIcon name='terminal' />
			) : (
				<AgentProviderIcon agents={[lead.agent]} gradientPrefix={gradientPrefix} />
			);
	}
	return (
		<div
			className={styles['root']}
			data-narrow={narrow ? '' : undefined}
			data-process={lead === undefined ? '' : undefined}
			data-stale={stale ? '' : undefined}
		>
			<span className={styles['what']}>
				<span className={styles['icon']}>{icon}</span>
				<span className={styles['name']}>
					<CutText text={name} />
				</span>
				{mark === null ? null : <WorkbenchMachineMarkText mark={mark} />}
				{ports.length === 0 ? null : (
					<span className={styles['ports']}>{ports.map((port) => `:${port}`).join(' ')}</span>
				)}
				{place === undefined ? null : (
					<span className={styles['place']}>
						<CutText text={place} />
					</span>
				)}
				{place === undefined || detail === '' ? null : <span className={styles['between']}>·</span>}
				<span className={styles['detail']}>
					<CutText text={detail} />
				</span>
			</span>
			<span className={styles['figure']}>{processor}</span>
			<span className={styles['figure']}>{memory}</span>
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
