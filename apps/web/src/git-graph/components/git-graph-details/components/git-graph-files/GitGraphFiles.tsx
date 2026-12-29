import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { useLayoutEffect, useMemo, useState, type ReactNode, type RefObject } from 'react';

import {
	ChangedFileRow,
	changedFileRows,
	changedFilesRowName,
	ChangedFilesTree,
	changedFoldersOf,
	type ChangedFilesItem,
	type ChangedFilesPlace,
	type ChangedFilesTreeRow,
} from '../../../../../changed-files';
import { fileNameComparer } from '../../../../../file-session';
import {
	VirtualTree,
	VirtualTreeSegments,
	type VirtualTreeContextMenuEvent,
	type VirtualTreeOpenEvent,
	type VirtualTreeRowState,
} from '../../../../../virtual-tree';
import { useGraphMenu } from '../../../../hooks/useGraphMenu';
import type { GraphPanes } from '../../../../model/graph-panes';
import type { GraphChange } from '../../../../model/GraphChangeReads';
import type { GraphDetailsView } from '../../../../model/GraphDetailsView';
import type { GraphTabOpening } from '../../../../types/git-graph-host';
import type { GraphMenuGroup } from '../../../../types/graph-menu';
import { graphFiles, type GraphFile } from '../../../../utils/graph-files';
import { GitGraphMenu } from '../../../git-graph-menu/GitGraphMenu';
import { GitGraphLineCount } from '../git-graph-line-count/GitGraphLineCount';

interface GitGraphFilesProps {
	readonly changes: readonly GraphChange[];
	/** How the details they are in were left, whose list goes on from there. */
	readonly details: GraphDetailsView;
	/** Holds the list, which takes the keys. */
	readonly list: RefObject<HTMLDivElement | null>;
	readonly menuOf: (change: GraphChange) => readonly GraphMenuGroup[];
	/** What can be done with a folder, by its path. */
	readonly menuOfFolder: (path: string) => readonly GraphMenuGroup[];
	/** Gives the keys back to the graph. */
	readonly onLeave: () => void;
	readonly onOpen: (change: GraphChange, opening: GraphTabOpening) => void;
	readonly place: ChangedFilesPlace;
	readonly platform: KeyboardShortcutPlatform;
	readonly view: GraphPanes['files'];
}

type FilesRow = ChangedFilesTreeRow<GraphFile>;

const ROW_HEIGHT = 24;

function isFile({ element }: FilesRow): boolean {
	return element.kind === 'file';
}

/** The files a change touches: a click shows what changed in one, a double click keeps that open. */
export function GitGraphFiles({
	changes,
	details,
	list,
	menuOf,
	menuOfFolder,
	onLeave,
	onOpen,
	place,
	platform,
	view,
}: GitGraphFilesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const menu = useGraphMenu(list);
	const [files] = useState(() => new ChangedFilesTree<GraphFile>(details.files));
	const rows = useMemo(
		() =>
			changedFileRows(
				graphFiles(changes, place),
				view,
				place,
				fileNameComparer(resolveOrchbeeLocale([intl.locale])),
			),
		[changes, intl.locale, place, view],
	);
	useLayoutEffect(() => {
		files.show(rows, null);
	}, [files, rows]);
	useLayoutEffect(
		() => () => {
			details.files = files.left();
		},
		[details, files],
	);
	const open = useMemoizedFn(
		({ pinned, preserveFocus, row }: VirtualTreeOpenEvent<string, ChangedFilesItem<GraphFile>>) => {
			if (row.element.kind !== 'file') return;
			onOpen(row.element.file.change, { focus: !preserveFocus, preview: !pinned });
		},
	);
	const openMenu = useMemoizedFn(
		({ segment }: VirtualTreeContextMenuEvent<string, ChangedFilesItem<GraphFile>>) => {
			const element = segment?.element;
			if (element?.kind === 'file') menu.show(menuOf(element.file.change));
			else menu.show(element?.kind === 'folder' ? menuOfFolder(element.path) : []);
		},
	);
	const renderRow = useMemo(
		() =>
			({ element, segments }: FilesRow, state: VirtualTreeRowState): ReactNode =>
				element.kind === 'file' ? (
					<ChangedFileRow
						file={element.file}
						place={place}
						showsFolder={view === 'list'}
						state={state}
					>
						<GitGraphLineCount lines={element.file.change.change} selected={state.selected} />
					</ChangedFileRow>
				) : (
					<VirtualTreeSegments
						names={changedFoldersOf(segments.map((segment) => segment.element))}
						state={state}
					/>
				),
		[place, view],
	);
	return (
		<GitGraphMenu menu={menu}>
			<VirtualTree
				alignIconWithTwistie={isFile}
				keyboardNavigationLabel={changedFilesRowName}
				keyboardScope={{ widget: 'git-graph-files' }}
				label={intl.formatMessage(gitGraphMessages.files, { count: changes.length })}
				model={files.tree}
				platform={platform}
				renderRow={renderRow}
				rowHeight={ROW_HEIGHT}
				surface='sheet'
				treeReference={list}
				onContextMenu={openMenu}
				onEscape={() => {
					onLeave();
					return true;
				}}
				onOpen={open}
			/>
		</GitGraphMenu>
	);
}
