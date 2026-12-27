import type { ReactElement } from 'react';

import { DesktopCloseUp } from '../../../../../desktop-close-up/DesktopCloseUp';
import {
	DesktopProjectList,
	type ListedProject,
} from '../../../../../desktop-project-list/DesktopProjectList';
import { WorktreeForm } from './components/worktree-form/WorktreeForm';
import styles from './WorktreesPicture.module.css';

// Names are English in every page language.
const PROJECTS: readonly ListedProject[] = [
	{
		name: 'shop',
		workspaces: [
			{
				name: 'shop',
				color: 'indigo',
				branch: 'main',
				agents: [{ title: 'Answer support mail', state: 'idle' }],
			},
			{
				name: 'passkeys',
				color: 'violet',
				branch: 'feat/passkeys',
				selected: true,
				agents: [
					{ title: 'Write the passkey API', state: 'working', current: true },
					{ title: 'Build the sign-in page', state: 'done' },
				],
			},
			{
				name: 'photos',
				color: 'teal',
				branch: 'smaller-photos',
				agents: [{ title: 'Shrink the photos', state: 'working' }],
			},
			{
				name: 'refunds',
				color: 'purple',
				branch: 'feat/refunds',
				agents: [{ title: 'Refund part of an order', state: 'attention' }],
			},
		],
	},
];

/** Four branches of one Project in the application's list, each a Workspace with Agents of its own, and
 * the form that adds one more. It is a picture labelled by `label`. */
export function WorktreesPicture({ label }: { label: string }): ReactElement {
	return (
		<DesktopCloseUp label={label}>
			<div className={styles['scene']}>
				<DesktopProjectList projects={PROJECTS} />
				<WorktreeForm branch='gift-cards' folders='~/code/shop-worktrees/' />
			</div>
		</DesktopCloseUp>
	);
}
