import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import { VirtualTreeLabel } from '../../../virtual-tree';
import type { ScmFileHighlights } from '../../model/scm-navigation-text';
import type { ScmStatusColor } from '../../model/scm-resource';
import styles from './ScmChangeRow.module.css';

/** The letters at a file's far end. */
interface ScmChangeMark {
	readonly color: ScmStatusColor;
	readonly letters: string;
	/** What the letters stand for, which the row's hover says after the path. */
	readonly text: string;
}

interface ScmChangeRowProps {
	/** The row's text: a group's name, a folder's compact path, or a file's name. */
	readonly label: string;
	/** A file's folder in list view; empty for none. */
	readonly description: string;
	/** The characters of the label and of the description that the tree's find matched. */
	readonly highlights: ScmFileHighlights;
	/** A folder's or file's path, which the row's hover says; null on other rows. */
	readonly path: string | null;
	/** A group's number of changes; null on other rows. */
	readonly count: string | null;
	/** The file whose icon the row starts with; null on rows without one. */
	readonly icon: { readonly name: string; readonly path: string } | null;
	/** A file's status; null on other rows. */
	readonly mark: ScmChangeMark | null;
	/** Whether the name is struck through, as a deleted file's is among the changes. */
	readonly struckThrough: boolean;
	/** Whether the row holds the tree's focus, which shows its buttons as a hover does. */
	readonly focused: boolean;
	/** The row's inline buttons. */
	readonly actions: ReactNode;
}

/**
 * One row of the Changes or of a commit's: a group with its count, a folder in tree view, or a file
 * with its icon, its folder in list view and its status letters, colored as VS Code colors only the
 * letters. Its buttons take the room before the count or letters while the row is hovered or focused.
 */
export function ScmChangeRow({
	actions,
	count,
	description,
	focused,
	highlights,
	icon,
	label,
	mark,
	path,
	struckThrough,
}: ScmChangeRowProps): ReactNode {
	return (
		<span
			className={styles['root']}
			data-focused={focused ? '' : undefined}
			data-tree-hover={path === null || mark === null ? path : `${path} • ${mark.text}`}
		>
			{icon === null ? null : <FileIcon name={icon.name} path={icon.path} />}
			<span className={styles['name']} data-struck-through={struckThrough ? '' : undefined}>
				<VirtualTreeLabel highlights={highlights.name} text={label} />
			</span>
			{description === '' ? null : (
				<span className={styles['description']}>
					<VirtualTreeLabel highlights={highlights.description} text={description} />
				</span>
			)}
			<span className={styles['actions']}>{actions}</span>
			{count === null ? null : <span className={styles['count']}>{count}</span>}
			{mark === null ? null : (
				<span
					aria-label={mark.text}
					className={styles['mark']}
					data-git-color={mark.color}
					role='img'
				>
					{mark.letters}
				</span>
			)}
		</span>
	);
}
