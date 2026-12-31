import { type MessageDescriptor, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Dialog, DialogContent, DialogTitle } from '@orchbee/ui/components';
import * as React from 'react';

import type { UsageChartLook } from '../../../../types/workbench-usage-page';
import { useShownUsage } from '../../hooks/useShownUsage';
import { clockDate } from '../../model/usage-clock';
import type { UsageMoment } from '../../model/usage-range';
import { addsUp } from '../../model/usage-series';
import type { UsageDimension, UsageMember, UsageTable } from '../../model/usage-table';
import type { UsageSplit } from '../../model/usage-view';
import type { UsageChoice } from '../../model/UsagePageModel';
import { limitsPicture } from '../../utils/limitsPicture';
import { usagePicture } from '../../utils/usagePicture';
import { ShareView } from '../share-view/ShareView';
import styles from './ShareDialog.module.css';

interface SharedUsageProps extends UsageChartLook {
	/** What the page shows. */
	readonly choice: UsageChoice;
	/** Whether all records are read. */
	readonly complete: boolean;
	readonly moment: UsageMoment;
	readonly nameOf: (dimension: UsageDimension, member: UsageMember) => string;
	readonly table: UsageTable;
	readonly onDivide: (split: UsageSplit) => void;
}

interface ShareDialogProps extends SharedUsageProps {
	readonly open: boolean;
	/** What opened it, which takes the keyboard back. */
	readonly opener: React.RefObject<HTMLButtonElement | null>;
	readonly onClose: () => void;
}

/** What a picture may be divided by: names of folders, machines and accounts stay with the person. */
const SHARED_SPLITS: readonly { readonly name: MessageDescriptor; readonly split: UsageSplit }[] = [
	{ name: usagePageMessages.listAgents, split: 'agent' },
	{ name: usagePageMessages.listModels, split: 'model' },
	{ name: usagePageMessages.listKinds, split: 'kind' },
	{ name: usagePageMessages.listWriters, split: 'writer' },
];

/**
 * The picture of what the page shows, large over it for one look, to be taken along. The page stays
 * as it was behind it. Its button, Escape and a press beside it close it.
 */
export function ShareDialog({
	chart,
	choice,
	complete,
	moment,
	nameOf,
	onChart,
	onClose,
	onDivide,
	open,
	opener,
	table,
}: ShareDialogProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const copy = React.useRef<HTMLButtonElement>(null);
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!next) onClose();
			}}
		>
			<DialogContent
				className={styles['root']}
				closeLabel={intl.formatMessage(usagePageMessages.shareClose)}
				finalFocus={opener}
				initialFocus={copy}
			>
				<DialogTitle className={styles['title']}>
					{intl.formatMessage(usagePageMessages.share)}
				</DialogTitle>
				<SharedUsage
					chart={chart}
					choice={choice}
					complete={complete}
					copy={copy}
					moment={moment}
					nameOf={nameOf}
					table={table}
					onChart={onChart}
					onDivide={onDivide}
				/>
			</DialogContent>
		</Dialog>
	);
}

/** What the page shows without the names that are the person's own, worked out while it is open. */
function SharedUsage({
	chart,
	choice,
	complete,
	copy,
	moment,
	nameOf,
	onChart,
	onDivide,
	table,
}: SharedUsageProps & {
	readonly copy: React.RefObject<HTMLButtonElement | null>;
}): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { metric } = choice;
	const { accounts, fineFrom, now } = moment;
	const own = choice.own ?? 'agent';
	const split = SHARED_SPLITS.find((shared) => shared.split === choice.split)?.split ?? own;
	const shown = useShownUsage(table, choice, split, moment, complete);
	return (
		<ShareView
			chart={chart}
			copy={copy}
			fileName={(subject) => `orchbee-${subject}-${clockDate(now).toISOString().slice(0, 10)}.png`}
			limits={limitsPicture(intl, accounts, now)}
			picture={usagePicture(intl, {
				fineFrom,
				form: chart.form,
				metric,
				nameOf,
				now,
				shown,
				table,
			})}
			split={split}
			splits={SHARED_SPLITS.filter((shared) => addsUp(shared.split, metric)).sort(
				(left, right) => Number(right.split === own) - Number(left.split === own),
			)}
			onChart={onChart}
			onSplit={onDivide}
		/>
	);
}
