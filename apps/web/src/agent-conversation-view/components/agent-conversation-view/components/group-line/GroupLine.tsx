import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GroupRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { summaryIcon } from '../../utils/step-icons';
import { ProcessLine } from '../process-line/ProcessLine';
import { StepSummary } from '../step-summary/StepSummary';

interface GroupLineProps {
	readonly row: GroupRow;
}

/**
 * Steps that came one after another, summed up in one line under the sign of the first kind it
 * names, which opens to each of them in place, at the same start as the line.
 */
export function GroupLine({ row }: GroupLineProps): ReactNode {
	const { toggle } = useConversationView();
	return (
		<ProcessLine
			icon={<ProductIcon name={summaryIcon(row.summary)} />}
			open={row.open}
			words={<StepSummary counts={row.summary} />}
			onOpenChange={(open) => toggle(row, open)}
		/>
	);
}
