import { usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import type { UsageChartLook } from '../../../../types/workbench-usage-page';
import { PageSwitch } from '../../../page-switch/PageSwitch';

/** One curve through all times, or a bar for each. */
export function ChartFormSwitch({ chart, onChart }: UsageChartLook): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<PageSwitch
			choices={[
				{ label: intl.formatMessage(usagePageMessages.chartCurve), value: 'curve' },
				{ label: intl.formatMessage(usagePageMessages.chartBars), value: 'bars' },
			]}
			label={intl.formatMessage(usagePageMessages.chartForm)}
			value={chart.form}
			onChoose={(form) => onChart({ ...chart, form })}
		/>
	);
}
