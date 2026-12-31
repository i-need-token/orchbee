import { type MessageDescriptor, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
import type * as React from 'react';

import type { UsageChartLook } from '../../../../types/workbench-usage-page';
import type { TrendForm } from '../../model/trendShapes';
import { IconAction } from '../icon-action/IconAction';
import styles from './FormSwitch.module.css';

interface Form {
	readonly form: TrendForm;
	readonly icon: ProductIconName;
	readonly name: MessageDescriptor;
}

const FORMS: readonly Form[] = [
	{ form: 'hairs', icon: 'chart-lines', name: usagePageMessages.chartHairs },
	{ form: 'bars', icon: 'chart-bars', name: usagePageMessages.chartBars },
	{ form: 'curve', icon: 'chart-curve', name: usagePageMessages.chartCurve },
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
			{FORMS.map(({ form, icon, name }) => (
				<IconAction
					key={form}
					icon={icon}
					label={intl.formatMessage(name)}
					pressed={form === chart.form}
					onPress={() => onChart({ ...chart, form })}
				/>
			))}
		</div>
	);
}
