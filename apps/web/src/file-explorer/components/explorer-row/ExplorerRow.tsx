import { fileExplorerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import { useSyncExternalStore, type ReactNode } from 'react';

import {
	VirtualTreeLabel,
	VirtualTreeSegments,
	type VirtualTreeRow,
	type VirtualTreeRowState,
} from '../../../virtual-tree';
import type { ExplorerEdit } from '../../model/ExplorerEdit';
import type { ExplorerFind } from '../../model/ExplorerFind';
import { explorerCutKeys } from '../../model/explorerCutKeys';
import type { ExplorerGitDecorations } from '../../model/ExplorerGitDecorations';
import type { ExplorerItem } from '../../model/explorer-item';
import type { ExplorerFileClipboard } from '../../types/explorer-file-operations';
import { ExplorerNameInput } from '../explorer-name-input/ExplorerNameInput';
import {
	useExplorerRowDecoration,
	type ExplorerRowDecoration,
} from './hooks/useExplorerRowDecoration';
import styles from './ExplorerRow.module.css';

interface ExplorerRowProps {
	/** The window's Explorer clipboard, whose cut rows dim. */
	readonly clipboard: ExplorerFileClipboard;
	/** The session's Git decorations; null while there are none to draw. */
	readonly decorations: ExplorerGitDecorations | null;
	/** The inline name edit, whose input takes the place of its row's label. */
	readonly edit: ExplorerEdit;
	/** The find through the session's file lists, which counts its matches below folders; or none. */
	readonly find: ExplorerFind | null;
	/** The machine that holds the tree's files, where alone a cut dims rows. */
	readonly machine: string;
	readonly row: VirtualTreeRow<string, ExplorerItem>;
	/** The row's state as the tree draws it, which the names of a compact row take. */
	readonly state: VirtualTreeRowState;
}

interface ExplorerRowMarkProps {
	readonly badge: NonNullable<ExplorerRowDecoration['badge']>;
	readonly color: ExplorerRowDecoration['color'];
	/** What the mark means, as its name and tooltip say it. */
	readonly tooltip: string;
}

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** VS Code's count of the find's matches below a collapsed folder, after the folder's name. */
function ExplorerRowMatches({ count }: { readonly count: number }): ReactNode {
	const intl = useOrchbeeIntl();
	const tooltip = intl.formatMessage(fileExplorerMessages.findFolderMatches, { count });
	return (
		<Tooltip>
			<TooltipTrigger
				render={<span aria-label={tooltip} className={styles['matches']} role='img' />}
			>
				{intl.formatNumber(count)}
			</TooltipTrigger>
			<TooltipContent side='bottom'>{tooltip}</TooltipContent>
		</Tooltip>
	);
}

function ExplorerRowMark({ badge, color, tooltip }: ExplorerRowMarkProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span
						aria-label={tooltip}
						className={styles['mark']}
						data-descendants={badge.kind === 'descendants' ? '' : undefined}
						data-git-color={color ?? undefined}
						role='img'
					/>
				}
			>
				{badge.kind === 'letters' ? badge.text : <ProductIcon name='contains-emphasized' />}
			</TooltipTrigger>
			<TooltipContent side='bottom'>{tooltip}</TooltipContent>
		</Tooltip>
	);
}

/**
 * One Explorer row's label: a file's Seti icon, since Seti has no folder icons, the entry's name,
 * and VS Code's decorations. Git's color tints the name and the mark at the far end, which shows
 * the row's letters, Git's ahead of the Explorer's own ⤷ for a link or ? for an entry that is
 * neither a file nor a folder; a folder with changes below it shows a dot in their color instead.
 * A compact row names each of its folders, as VS Code's compact folders do, and carries the
 * decorations of the last. An entry `files.exclude` hides, which shows only on the way to the
 * overlay's active file, is deemphasized as VS Code's Explorer draws it, unless Git colors it. The
 * characters the tree's find matched are highlighted in the names, and while it highlights, a
 * collapsed folder counts the matches its search found below it after its name. While an edit names
 * an item of the row, its input stands in the label's place, and a row whose item was cut is dimmed
 * until a paste moves it, as in VS Code. Its hover gives the whole path and what the decorations mean.
 */
export function ExplorerRow({
	clipboard,
	decorations,
	edit,
	find,
	machine,
	row,
	state,
}: ExplorerRowProps): ReactNode {
	const item = row.element;
	const decoration = useExplorerRowDecoration(decorations, item);
	const editing = useSyncExternalStore(edit.subscribe, () => {
		const view = edit.getSnapshot();
		return view !== null && row.segments.some((segment) => segment.key === view.key)
			? view.id
			: null;
	});
	const cut = useSyncExternalStore(
		clipboard.subscribe,
		() => explorerCutKeys(clipboard.get(), machine)?.has(row.key) === true,
	);
	const matches = useSyncExternalStore(find === null ? subscribeToNothing : find.subscribe, () =>
		find === null || !item.directory ? 0 : find.matchesBelow(row.key),
	);
	// The row itself holds the input; its sticky copy keeps the label.
	if (editing !== null && !state.sticky) {
		return (
			<span className={styles['root']}>
				<ExplorerNameInput edit={edit} key={editing} />
			</span>
		);
	}
	// VS Code's hover over a row.
	const title =
		decoration === null || decoration.tooltip === ''
			? item.path
			: `${item.path} • ${decoration.tooltip}`;
	return (
		<span className={styles['root']} data-cut={cut ? '' : undefined} title={title}>
			{item.directory ? null : <FileIcon name={item.name} path={item.path} />}
			<span
				className={styles['name']}
				data-excluded={item.excluded ? '' : undefined}
				data-git-color={decoration?.color ?? undefined}
			>
				{state.compact === null ? (
					<VirtualTreeLabel highlights={state.highlights} text={item.name} />
				) : (
					<VirtualTreeSegments
						names={row.segments.map((segment) => segment.element.name)}
						state={state}
					/>
				)}
			</span>
			{matches > 0 && row.collapsed ? <ExplorerRowMatches count={matches} /> : null}
			{decoration !== null && decoration.badge !== null ? (
				<ExplorerRowMark
					badge={decoration.badge}
					color={decoration.color}
					tooltip={decoration.tooltip}
				/>
			) : null}
		</span>
	);
}
