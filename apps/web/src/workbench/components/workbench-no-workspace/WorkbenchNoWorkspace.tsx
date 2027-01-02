import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, Kbd, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { StartWorkCommands } from '../../types/workbench-start-work';
import { firstWorkspaceRows } from '../../utils/first-workspace-rows';
import styles from './WorkbenchNoWorkspace.module.css';

interface WorkbenchNoWorkspaceProps {
	readonly startWork: StartWorkCommands;
}

/** What a window without any Workspace shows: the `+`'s ways to one, with what each of them gives. */
export function WorkbenchNoWorkspace({ startWork }: WorkbenchNoWorkspaceProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']} data-slot='workbench-no-workspace'>
			<p className={styles['question']}>
				{intl.formatMessage(workbenchMessages.workspaceFirstTitle)}
			</p>
			<div className={styles['ways']}>
				{firstWorkspaceRows(intl, startWork).map(
					({ icon, id, label, note, onSelect, shortcut }) => (
						<Button
							className={styles['way']}
							key={id}
							size='sm'
							type='button'
							variant='ghost'
							onClick={onSelect}
						>
							<ProductIcon name={icon} />
							<span className={styles['words']}>
								<span className={styles['name']}>
									{label}
									{shortcut === undefined ? null : (
										<Kbd aria-hidden='true' className={styles['key']}>
											{shortcut}
										</Kbd>
									)}
								</span>
								<span className={styles['note']}>{note}</span>
							</span>
						</Button>
					),
				)}
			</div>
		</div>
	);
}
