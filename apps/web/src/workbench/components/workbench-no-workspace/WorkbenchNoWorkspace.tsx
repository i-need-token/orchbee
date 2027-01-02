import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, Kbd, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { StartWorkCommands } from '../../types/workbench-start-work';
import { firstWorkspaceRows } from '../../utils/first-workspace-rows';
import styles from './WorkbenchNoWorkspace.module.css';

interface WorkbenchNoWorkspaceProps {
	readonly startWork: StartWorkCommands;
}

/** What a window without any Workspace shows: that there is none, and the `+`'s ways to one. */
export function WorkbenchNoWorkspace({ startWork }: WorkbenchNoWorkspaceProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']} data-slot='workbench-no-workspace'>
			<p className={styles['fact']}>{intl.formatMessage(workbenchMessages.workspaceNoneOpen)}</p>
			{firstWorkspaceRows(intl, startWork).map(({ icon, id, label, onSelect, shortcut }) => (
				<Button
					className={styles['way']}
					key={id}
					size='sm'
					type='button'
					variant='ghost'
					onClick={onSelect}
				>
					<ProductIcon name={icon} />
					{label}
					{shortcut === undefined ? null : <Kbd aria-hidden='true'>{shortcut}</Kbd>}
				</Button>
			))}
		</div>
	);
}
