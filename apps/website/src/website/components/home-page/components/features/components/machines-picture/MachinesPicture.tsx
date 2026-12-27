import type { ReactElement } from 'react';

import { DesktopCloseUp } from '../../../../../desktop-close-up/DesktopCloseUp';
import {
	DesktopProjectList,
	type ListedProject,
} from '../../../../../desktop-project-list/DesktopProjectList';
import type { Machine } from '../../../../../machine-mark/MachineMark';
import styles from './MachinesPicture.module.css';

// Two more computers saved to the Session. Names are English in every page language.
const BUILD_BOX: Machine = { name: 'build-box', color: 'violet' };
const MAC_MINI: Machine = { name: 'mac-mini', color: 'teal' };

const PROJECTS: readonly ListedProject[] = [
	{
		name: 'shop',
		workspaces: [
			{
				name: 'search',
				color: 'teal',
				branch: 'faster-search',
				agents: [
					{ title: 'Speed up search', state: 'working' },
					{
						title: 'Load test',
						state: 'working',
						machine: BUILD_BOX,
					},
				],
			},
			{
				name: 'app',
				color: 'indigo',
				branch: 'feat/offline',
				selected: true,
				agents: [
					{
						title: 'Test on a Mac',
						state: 'done',
						machine: MAC_MINI,
						current: true,
					},
					{
						title: 'Build for iPhone',
						state: 'working',
						machine: MAC_MINI,
					},
				],
			},
			{
				name: 'backups',
				color: 'purple',
				branch: 'main',
				agents: [
					{
						title: 'Restore a backup',
						state: 'attention',
						machine: BUILD_BOX,
					},
				],
			},
		],
	},
];

/** The application's list with Agents on this computer and on two others, whose names end their rows in
 * each computer's color. It is a picture labelled by `label`. */
export function MachinesPicture({ label }: { label: string }): ReactElement {
	return (
		<DesktopCloseUp label={label}>
			<div className={styles['scene']}>
				<DesktopProjectList projects={PROJECTS} />
			</div>
		</DesktopCloseUp>
	);
}
