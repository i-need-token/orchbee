import type { ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { VirtualTreeRowAction } from '../../../virtual-tree';
import type { ScmRowCommand } from '../../model/scm-menus';
import styles from './ScmRowActions.module.css';

/** The icon of each command a row can show as a button, as VS Code's Git extension draws it. */
const COMMAND_ICONS: Partial<Record<ScmRowCommand, ProductIconName>> = {
	clean: 'discard',
	'clean-all': 'discard',
	'open-file': 'go-to-file',
	stage: 'add',
	'stage-all': 'add',
	'stage-all-merge': 'add',
	unstage: 'remove',
	'unstage-all': 'remove',
	'view-changes': 'diff-multiple',
	'view-staged-changes': 'diff-multiple',
};

/** One button: the command it runs and its title. */
export interface ScmRowAction {
	readonly command: ScmRowCommand;
	readonly label: string;
}

interface ScmRowActionsProps {
	readonly actions: readonly ScmRowAction[];
	readonly onRun: (command: ScmRowCommand) => void;
}

/** A row's inline buttons, VS Code's `inline` menu group, left to right. */
export function ScmRowActions({ actions, onRun }: ScmRowActionsProps): ReactNode {
	return (
		<span className={styles['root']}>
			{actions.map(({ command, label }) => {
				const icon = COMMAND_ICONS[command];
				if (icon === undefined) return null;
				return (
					<VirtualTreeRowAction
						icon={icon}
						key={command}
						label={label}
						onRun={() => onRun(command)}
					/>
				);
			})}
		</span>
	);
}
