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

/** VS Code's longest match hover. */
const HOVER_MAXIMUM = 999;
/** The characters past the match's end that VS Code's match name quotes. */
const NAME_TRAILING = 150;

/** One of a row's inline buttons. */
interface SearchRowAction {
	/** The button's name, with its key. */
	readonly label: string;
	readonly run: () => void;
}

/** A row's inline buttons. */
interface SearchRowActions {
	/** Takes the row out of the results. */
	readonly dismiss: SearchRowAction;
	/** The row's Replace, or a file's or a folder's Replace All; null while replace is not active. */
	readonly replace: SearchRowAction | null;
}

interface SearchResultRowProps {
	/** The row's buttons, which show while it is hovered, focused or selected; null otherwise. */
	readonly actions: SearchRowActions | null;
	/** Git's decorations, which file rows show; null while there are none. */
	readonly gitDecorations: FileOverlayGitDecorations | null;
	readonly item: SearchTreeRow;
	/** What replaces each match, which match rows then show; null while they show none. */
	readonly replacement: TextSearchReplacement | null;
	/** The root the search searched, which file folders are told relative to. */
	readonly root: string | null;
	readonly rules: FilePathRules;
	/** Whether a folder or a file shows its count, which gives up its place while the row is hovered or focused. */
	readonly showsCount: boolean;
}

interface RowActionsProps {
	readonly actions: SearchRowActions | null;
	readonly icon: 'replace' | 'replace-all';
}

function RowActions({ actions, icon }: RowActionsProps): ReactNode {
	if (actions === null) return null;
	const { dismiss, replace } = actions;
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
}

function CountBadge({ count }: CountBadgeProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span
			className={styles['count']}
			data-tree-hover={intl.formatMessage(fileSearchMessages.viewFileMatches, { count })}
		>
			{count}
		</span>
	);
}

interface FolderRowProps extends Pick<
	SearchResultRowProps,
	'actions' | 'root' | 'rules' | 'showsCount'
> {
	readonly item: SearchTreeFolder;
}

function FolderRow({ actions, item, root, rules, showsCount }: FolderRowProps): ReactNode {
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
		<span className={styles['root']} data-tree-hover={path}>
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
			{showsCount ? <CountBadge count={count} /> : null}
			<RowActions actions={actions} icon='replace-all' />
		</span>
	);
}

interface FileRowProps extends Pick<
	SearchResultRowProps,
	'actions' | 'gitDecorations' | 'root' | 'rules' | 'showsCount'
> {
	readonly item: SearchTreeFile;
}

function FileRow({
	actions,
	gitDecorations,
	item,
	root,
	rules,
	showsCount,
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
			data-git-color={git?.color ?? undefined}
			data-tree-hover={
				git === null || git.tooltip === '' ? file.path : `${file.path} • ${git.tooltip}`
			}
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
			{showsCount ? <CountBadge count={count} /> : null}
			<RowActions actions={actions} icon='replace-all' />
		</span>
	);
}

interface MatchRowProps extends Pick<SearchResultRowProps, 'actions' | 'replacement'> {
	readonly match: TextSearchMatchRow;
}

function MatchRow({ actions, match, replacement }: MatchRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { preview, range } = match;
	const [startLine, startColumn, endLine, endColumn] = range;
	const moreLines = endLine - startLine;
	const replaced = replacement?.textFor(match.matched, match.context) ?? null;
	const line = `${preview.fullBefore}${replaced ?? preview.inside}${preview.after}`
		.trim()
		.slice(0, HOVER_MAXIMUM);
	const text = (match.lines[0] ?? '').slice(0, endColumn + 1 + NAME_TRAILING);
	return (
		<span className={styles['root']} data-tree-hover={line}>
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
					data-tree-hover={intl.formatMessage(fileSearchMessages.viewMoreLines, {
						count: moreLines,
					})}
				>
					{`+${moreLines}`}
				</span>
			) : null}
			<span aria-hidden='true' className={styles['match']}>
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
			<RowActions actions={actions} icon='replace' />
		</span>
	);
}

/**
 * One row of the results as VS Code's Search view draws it: a folder searched, one of the tree or Other
 * files, with the matches below it; a file with its icon, in the list its folder, Git's color and
 * letter, and its matches; or a match's line with the match highlighted, `+N` before it when it spans
 * more lines, and while the replace box holds text, the match struck through before what replaces it. Its
 * buttons are its Dismiss, and while replace is active its Replace or Replace All before it. Each row's
 * name is VS Code's.
 */
export function SearchResultRow({
	actions,
	gitDecorations,
	item,
	replacement,
	root,
	rules,
	showsCount,
}: SearchResultRowProps): ReactNode {
	switch (item.kind) {
		case 'folder':
			return (
				<FolderRow
					actions={actions}
					item={item}
					root={root}
					rules={rules}
					showsCount={showsCount}
				/>
			);
		case 'file':
			return (
				<FileRow
					actions={actions}
					gitDecorations={gitDecorations}
					item={item}
					root={root}
					rules={rules}
					showsCount={showsCount}
				/>
			);
		case 'match':
			return <MatchRow actions={actions} match={item.match} replacement={replacement} />;
	}
}
