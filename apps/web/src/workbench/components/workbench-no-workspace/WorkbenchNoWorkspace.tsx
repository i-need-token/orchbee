import { useOrchbeeIntl } from '@orchbee/i18n';
import { Button, Kbd, ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { StartWorkCommands } from '../../types/workbench-start-work';
import { newProjectRow, newWorkspaceRow } from '../../utils/start-work-rows';
import styles from './WorkbenchNoWorkspace.module.css';

interface WorkbenchNoWorkspaceProps {
	readonly startWork: StartWorkCommands;
}

/** What a window without any Workspace shows: what the `+` makes there, a Workspace or a Project. */
export function WorkbenchNoWorkspace({
	startWork: { createWorkspace, newProject, newWorkspaceShortcutLabel },
}: WorkbenchNoWorkspaceProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']} data-slot='workbench-no-workspace'>
			{[
				newWorkspaceRow(intl, () => createWorkspace(), newWorkspaceShortcutLabel),
				newProjectRow(intl, newProject),
			].map(({ icon, id, label, onSelect, shortcut }) => (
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
