import { type MessageDescriptor, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type * as React from 'react';

import type { UsageChartLook } from '../../../../types/workbench-usage-page';
import type { TrendForm } from '../../model/trendShapes';
import styles from './FormSwitch.module.css';

interface Form {
	/** A little picture of it, on a grid of 16. */
	readonly drawing: string;
	readonly form: TrendForm;
	readonly name: MessageDescriptor;
}

const FORMS: readonly Form[] = [
	{
		drawing: 'M2.5 13.5v-3M4.7 13.5v-6M6.9 13.5v-11M9.1 13.5v-5M11.3 13.5v-7.5M13.5 13.5v-4',
		form: 'hairs',
		name: usagePageMessages.chartHairs,
	},
	{
		drawing: 'M3.5 13v-4M8 13v-9.5M12.5 13v-6',
		form: 'bars',
		name: usagePageMessages.chartBars,
	},
	{
		drawing: 'M2.5 11.5c2.6 0 2.6-7 5.5-7s2.900 5 5.500 5',
		form: 'curve',
		name: usagePageMessages.chartCurve,
	},
];

/** The ways the chart can be drawn, each named by a little picture of it. */
export function FormSwitch({ chart, onChart }: UsageChartLook): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div
			aria-label={intl.formatMessage(usagePageMessages.chartForm)}
			className={styles['root']}
			role='group'
		>
			{FORMS.map(({ drawing, form, name }) => (
				<Tooltip key={form}>
					<TooltipTrigger
						render={
							<Button
								aria-label={intl.formatMessage(name)}
								aria-pressed={form === chart.form}
								className={styles['form']}
								size='icon-xs'
								variant='ghost'
								onClick={() => onChart({ ...chart, form })}
							/>
						}
					>
						<svg
							aria-hidden='true'
							className={styles['drawing']}
							data-form={form}
							viewBox='0 0 16 16'
						>
							<path d={drawing} />
						</svg>
					</TooltipTrigger>
					<TooltipContent side='bottom'>{intl.formatMessage(name)}</TooltipContent>
				</Tooltip>
			))}
		</div>
	);
}
