import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	type UnrecognizedRow,
	withoutDirectionControls,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { OutputLines } from '../output-lines/OutputLines';
import { ProcessLine } from '../process-line/ProcessLine';
import styles from './UnrecognizedLine.module.css';

interface UnrecognizedLineProps {
	readonly row: UnrecognizedRow;
}

/** A record no reader recognizes, by the type name it carries, which opens to the record itself. */
export function UnrecognizedLine({ row }: UnrecognizedLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const reference = row.record.record;
	return (
		<div className={styles['root']}>
			<ProcessLine
				icon={<ProductIcon name='question' />}
				open={row.open}
				words={intl.formatMessage(agentConversationMessages.unrecognized, {
					type: withoutDirectionControls(row.record.typeName),
				})}
				onOpenChange={(open) => toggle(row, open)}
			/>
			{row.open ? (
				<div className={styles['details']}>
					<div className={styles['box']}>
						<OutputLines
							quiet
							part='all'
							row={row}
							tail={false}
							terminal={false}
							text={{ kind: 'deferred', length: 0, preview: '', reference, tail: null }}
						/>
					</div>
				</div>
			) : null}
		</div>
	);
}
