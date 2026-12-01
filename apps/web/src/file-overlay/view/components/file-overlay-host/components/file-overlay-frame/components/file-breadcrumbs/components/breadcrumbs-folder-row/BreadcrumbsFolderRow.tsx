import { ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

import {
	VirtualTreeLabel,
	type VirtualTreeRowState,
} from '../../../../../../../../../../virtual-tree';
import { useFileOverlayHostGitDecorations } from '../../../../../../contexts/file-overlay-host-store';
import type { BreadcrumbsFolderItem } from '../breadcrumbs-folder/model/BreadcrumbsFolderTree';
import styles from './BreadcrumbsFolderRow.module.css';

interface BreadcrumbsFolderRowProps {
	readonly item: BreadcrumbsFolderItem;
	readonly state: VirtualTreeRowState;
}

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * A file or folder of the folder a breadcrumb opens, with the Explorer's decorations: Git's color, and
 * its letter, or a dot for changes below a folder, at the row's end.
 */
export function BreadcrumbsFolderRow({
	item: { directory, name, path },
	state,
}: BreadcrumbsFolderRowProps): ReactNode {
	const decorations = useFileOverlayHostGitDecorations();
	useSyncExternalStore(
		decorations?.subscribe ?? subscribeToNothing,
		() => decorations?.version() ?? 0,
	);
	useEffect(() => decorations?.show(path), [decorations, path]);
	const git = decorations?.decorationOf(path, directory) ?? null;
	return (
		<span
			className={styles['root']}
			data-git-color={git?.color ?? undefined}
			data-tree-hover={git === null || git.tooltip === '' ? path : `${path} • ${git.tooltip}`}
		>
			{directory ? null : <FileIcon name={name} path={path} />}
			<span className={styles['name']}>
				<VirtualTreeLabel highlights={state.highlights} text={name} />
			</span>
			{git === null || (git.letter === '' && !git.below) ? null : (
				<span
					aria-label={git.tooltip}
					className={styles['mark']}
					data-below={git.below ? '' : undefined}
					role='img'
				>
					{git.below ? <ProductIcon name='contains-emphasized' /> : git.letter}
				</span>
			)}
		</span>
	);
}
