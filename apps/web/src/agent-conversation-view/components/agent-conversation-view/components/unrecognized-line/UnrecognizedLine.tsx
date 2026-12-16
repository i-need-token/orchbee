import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { withoutDirectionControls } from '../../../../conversation-display-policy';
import type { UnrecognizedRow } from '../../../../conversation-rows';
import { useConversationView } from '../../contexts/conversation-view-context';
import { OutputLines } from '../output-lines/OutputLines';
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
			<button
				aria-expanded={row.open}
				className={styles['line']}
				type='button'
				onClick={() => toggle(row, !row.open)}
			>
				<ProductIcon name='question' size='menu-leading' />
				<span className={styles['text']}>
					{intl.formatMessage(agentConversationMessages.unrecognized, {
						type: withoutDirectionControls(row.record.typeName),
					})}
				</span>
				<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
			</button>
			{row.open ? (
				<div className={styles['details']}>
					<div className={styles['box']}>
						<OutputLines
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
