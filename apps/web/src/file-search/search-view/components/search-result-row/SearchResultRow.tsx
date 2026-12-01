import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import { useFileGitDecoration, type FileOverlayGitDecorations } from '../../../../file-overlay';
import { filePathKey, filePathName, type FilePathRules } from '../../../../file-session';
import { VirtualTreeRowAction } from '../../../../virtual-tree';
import { describeFileFolder, isNewFilePath, type TextSearchReplacement } from '../../../model';
import type { TextSearchMatchRow } from '../../../text-search';
import type { SearchTreeFile, SearchTreeFolder, SearchTreeRow } from '../../types/search-tree-item';
import { searchFilesBelow } from '../../utils/searchFilesBelow';
import styles from './SearchResultRow.module.css';

/** VS Code's longest match tooltip. */
const TITLE_MAXIMUM = 999;
/** The characters past the match's end that VS Code's match name quotes. */
const NAME_TRAILING = 150;

/** One of a row's inline buttons. */
interface SearchRowAction {
	/** The button's name, with its key. */
	readonly label: string;
	readonly run: () => void;
}

interface SearchResultRowProps {
	/** Takes the row out of the results. */
	readonly dismiss: SearchRowAction;
	/** Whether the row has the results' focus, which shows its buttons as hovering does. */
	readonly focused: boolean;
	/** Git's decorations, which file rows show; null while there are none. */
	readonly gitDecorations: FileOverlayGitDecorations | null;
	readonly item: SearchTreeRow;
	/** The row's Replace, or a file's or a folder's Replace All; null while replace is not active. */
	readonly replace: SearchRowAction | null;
	/** What replaces each match, which match rows then show; null while they show none. */
	readonly replacement: TextSearchReplacement | null;
	/** The root the search searched, which file folders are told relative to. */
	readonly root: string | null;
	readonly rules: FilePathRules;
	readonly selected: boolean;
}

interface RowStateProps {
	readonly dismiss: SearchRowAction;
	readonly focused: boolean;
	readonly replace: SearchRowAction | null;
	readonly selected: boolean;
}

interface RowActionsProps {
	readonly dismiss: SearchRowAction;
	readonly icon: 'replace' | 'replace-all';
	readonly replace: SearchRowAction | null;
}

function RowActions({ dismiss, icon, replace }: RowActionsProps): ReactNode {
	return (
		<span className={styles['actions']}>
			{replace === null ? null : (
				<VirtualTreeRowAction icon={icon} label={replace.label} onRun={replace.run} />
			)}
			<VirtualTreeRowAction icon='close' label={dismiss.label} onRun={dismiss.run} />
		</span>
	);
}

interface SpokenNameProps {
	readonly children: string;
}

/** A row's accessible name, VS Code's, which the screen reader reads in place of what shows. */
function SpokenName({ children }: SpokenNameProps): ReactNode {
	return <span className={styles['spoken']}>{children}</span>;
}

interface CountBadgeProps {
	readonly count: number;
	readonly title: string;
}

function CountBadge({ count, title }: CountBadgeProps): ReactNode {
	return (
		<span className={styles['count']} title={title}>
			{count}
		</span>
	);
}

interface FolderRowProps extends RowStateProps {
	readonly item: SearchTreeFolder;
	readonly root: string | null;
	readonly rules: FilePathRules;
}

function FolderRow({
	dismiss,
	focused,
	item,
	replace,
	root,
	rules,
	selected,
}: FolderRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { described, names, path } = item;
	let count = 0;
	for (const { matches } of searchFilesBelow(item.children)) count += matches.length;
	const isRoot =
		path !== null && root !== null && filePathKey(path, rules) === filePathKey(root, rules);
	const name =
		path === null
			? intl.formatMessage(fileSearchMessages.viewOtherFiles)
			: filePathName(path, rules) || path;
	const description =
		path === null || isRoot || !described ? '' : describeFileFolder(path, root, rules);
	return (
		<span
			className={styles['root']}
			data-focused={focused ? '' : undefined}
			data-selected={selected ? '' : undefined}
			title={path ?? undefined}
		>
			<SpokenName>
				{path === null
					? intl.formatMessage(fileSearchMessages.viewOtherFilesRow, { count })
					: intl.formatMessage(fileSearchMessages.viewFolderRow, { count, name })}
			</SpokenName>
			<span aria-hidden='true' className={styles['label']}>
				<span className={styles['name']}>
					{names === null ? name : names.join(rules.separator)}
				</span>
				{description === '' ? null : <span className={styles['description']}>{description}</span>}
			</span>
			{/* VS Code's folder badge counts the matches below it, as its file badges do. */}
			<CountBadge
				count={count}
				title={intl.formatMessage(fileSearchMessages.viewFileMatches, { count })}
			/>
			<RowActions dismiss={dismiss} icon='replace-all' replace={replace} />
		</span>
	);
}

interface FileRowProps extends RowStateProps {
	readonly gitDecorations: FileOverlayGitDecorations | null;
	readonly item: SearchTreeFile;
	readonly root: string | null;
	readonly rules: FilePathRules;
}

function FileRow({
	dismiss,
	focused,
	gitDecorations,
	item,
	replace,
	root,
	rules,
	selected,
}: FileRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { described, file } = item;
	const name = filePathName(file.path, rules);
	const folder = describeFileFolder(file.path, root, rules);
	const count = file.matches.length;
	const git = useFileGitDecoration(gitDecorations, isNewFilePath(file.path) ? null : file.path);
	return (
		<span
			className={styles['root']}
			data-focused={focused ? '' : undefined}
			data-git-color={git?.color}
			data-selected={selected ? '' : undefined}
			title={git === null || git.tooltip === '' ? file.path : `${file.path} • ${git.tooltip}`}
		>
			<SpokenName>
				{intl.formatMessage(fileSearchMessages.viewFileRow, {
					count,
					// VS Code names the folder of a file at the root as `dirname` does.
					folder: folder === '' ? '.' : folder,
					name,
				})}
			</SpokenName>
			<span aria-hidden='true' className={styles['label']}>
				<FileIcon name={name} path={file.path} />
				<span className={styles['name']}>{file.words ?? name}</span>
				{folder === '' || !described ? null : (
					<span className={styles['description']}>{folder}</span>
				)}
			</span>
			{git === null || git.letter === '' ? null : (
				<span aria-hidden='true' className={styles['mark']}>
					{git.letter}
				</span>
			)}
			<CountBadge
				count={count}
				title={intl.formatMessage(fileSearchMessages.viewFileMatches, { count })}
			/>
			<RowActions dismiss={dismiss} icon='replace-all' replace={replace} />
		</span>
	);
}

interface MatchRowProps extends RowStateProps {
	readonly match: TextSearchMatchRow;
	readonly replacement: TextSearchReplacement | null;
}

function MatchRow({
	dismiss,
	focused,
	match,
	replace,
	replacement,
	selected,
}: MatchRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { preview, range } = match;
	const [startLine, startColumn, endLine, endColumn] = range;
	const moreLines = endLine - startLine;
	const replaced = replacement?.textFor(match.matched, match.context) ?? null;
	const title = `${preview.fullBefore}${replaced ?? preview.inside}${preview.after}`
		.trim()
		.slice(0, TITLE_MAXIMUM);
	const text = (match.lines[0] ?? '').slice(0, endColumn + 1 + NAME_TRAILING);
	return (
		<span
			className={styles['root']}
			data-focused={focused ? '' : undefined}
			data-selected={selected ? '' : undefined}
		>
			<SpokenName>
				{replaced === null
					? intl.formatMessage(fileSearchMessages.viewMatchRow, {
							column: startColumn + 1,
							match: preview.inside,
							text,
						})
					: intl.formatMessage(fileSearchMessages.viewReplaceRow, {
							column: startColumn + 1,
							match: preview.inside,
							replacement: replaced,
							text,
						})}
			</SpokenName>
			{moreLines > 0 ? (
				<span
					aria-hidden='true'
					className={styles['lines']}
					title={intl.formatMessage(fileSearchMessages.viewMoreLines, { count: moreLines })}
				>
					{`+${moreLines}`}
				</span>
			) : null}
			<span aria-hidden='true' className={styles['match']} title={title}>
				{preview.before}
				{replaced === null ? (
					<span className={styles['inside']}>{preview.inside}</span>
				) : (
					<>
						<span className={styles['replaced']}>{preview.inside}</span>
						<span className={styles['replacement']}>{replaced}</span>
					</>
				)}
				{preview.after}
			</span>
			<RowActions dismiss={dismiss} icon='replace' replace={replace} />
		</span>
	);
}

/**
 * One row of the results as VS Code's Search view draws it: a folder searched, one of the tree or Other
 * files, with the matches below it; a file with its icon, in the list its folder, Git's color and
 * letter, and its matches; or a match's line with the match highlighted, `+N` before it when it spans
 * more lines, and while the replace box holds text, the match struck through before what replaces it. A
 * hovered, focused or selected row shows its Dismiss, and while replace is active its Replace or Replace
 * All before it. Each row's name is VS Code's.
 */
export function SearchResultRow({
	dismiss,
	focused,
	gitDecorations,
	item,
	replace,
	replacement,
	root,
	rules,
	selected,
}: SearchResultRowProps): ReactNode {
	switch (item.kind) {
		case 'folder':
			return (
				<FolderRow
					dismiss={dismiss}
					focused={focused}
					item={item}
					replace={replace}
					root={root}
					rules={rules}
					selected={selected}
				/>
			);
		case 'file':
			return (
				<FileRow
					dismiss={dismiss}
					focused={focused}
					gitDecorations={gitDecorations}
					item={item}
					replace={replace}
					root={root}
					rules={rules}
					selected={selected}
				/>
			);
		case 'match':
			return (
				<MatchRow
					dismiss={dismiss}
					focused={focused}
					match={item.match}
					replace={replace}
					replacement={replacement}
					selected={selected}
				/>
			);
	}
}
