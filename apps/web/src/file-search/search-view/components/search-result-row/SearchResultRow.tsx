import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import { filePathKey, filePathName, type FilePathRules } from '../../../../file-session';
import { VirtualTreeRowAction } from '../../../../virtual-tree';
import { describeFileFolder, type TextSearchReplacement } from '../../../model';
import type {
	TextSearchFileResult,
	TextSearchGroup,
	TextSearchMatchRow,
} from '../../../text-search';
import type { SearchTreeItem } from '../../types/search-tree-item';
import styles from './SearchResultRow.module.css';

/** VS Code's longest match tooltip. */
const TITLE_MAXIMUM = 999;
/** The characters past the match's end that VS Code's match name quotes. */
const NAME_TRAILING = 150;

/** A row's inline Replace, or Replace All for a file or a folder, while replace is active. */
interface SearchRowReplace {
	/** The button's name, with its key. */
	readonly label: string;
	readonly run: () => void;
}

interface SearchResultRowProps {
	/** Whether the row has the results' focus, which shows its button as hovering does. */
	readonly focused: boolean;
	readonly item: Exclude<SearchTreeItem, { readonly kind: 'input' }>;
	/** The row's button; null while replace is not active. */
	readonly replace: SearchRowReplace | null;
	/** What replaces each match, which match rows then show; null while they show none. */
	readonly replacement: TextSearchReplacement | null;
	/** The root the search searched, which file folders are told relative to. */
	readonly root: string | null;
	readonly rules: FilePathRules;
	readonly selected: boolean;
}

interface RowStateProps {
	readonly focused: boolean;
	readonly replace: SearchRowReplace | null;
	readonly selected: boolean;
}

interface RowActionsProps {
	readonly icon: 'replace' | 'replace-all';
	readonly replace: SearchRowReplace | null;
}

function RowActions({ icon, replace }: RowActionsProps): ReactNode {
	if (replace === null) return null;
	return (
		<span className={styles['actions']}>
			<VirtualTreeRowAction icon={icon} label={replace.label} onRun={replace.run} />
		</span>
	);
}

function matchCount(files: readonly TextSearchFileResult[]): number {
	let count = 0;
	for (const file of files) count += file.matches.length;
	return count;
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

interface GroupRowProps extends RowStateProps {
	readonly group: TextSearchGroup;
	readonly root: string | null;
	readonly rules: FilePathRules;
}

function GroupRow({ focused, group, replace, root, rules, selected }: GroupRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const count = matchCount(group.files);
	const { folder } = group;
	const isRoot =
		folder !== null && root !== null && filePathKey(folder, rules) === filePathKey(root, rules);
	const name =
		folder === null
			? intl.formatMessage(fileSearchMessages.viewOtherFiles)
			: filePathName(folder, rules) || folder;
	const description = folder === null || isRoot ? '' : describeFileFolder(folder, root, rules);
	return (
		<span
			className={styles['root']}
			data-actions={replace === null ? undefined : ''}
			data-focused={focused ? '' : undefined}
			data-selected={selected ? '' : undefined}
			title={folder ?? undefined}
		>
			<SpokenName>
				{folder === null
					? intl.formatMessage(fileSearchMessages.viewOtherFilesRow, { count })
					: intl.formatMessage(fileSearchMessages.viewFolderRow, { count, name })}
			</SpokenName>
			<span aria-hidden='true' className={styles['label']}>
				<span className={styles['name']}>{name}</span>
				{description === '' ? null : <span className={styles['description']}>{description}</span>}
			</span>
			{/* VS Code's folder badge counts the matches below it, as its file badges do. */}
			<CountBadge
				count={count}
				title={intl.formatMessage(fileSearchMessages.viewFileMatches, { count })}
			/>
			<RowActions icon='replace-all' replace={replace} />
		</span>
	);
}

interface FileRowProps extends RowStateProps {
	readonly file: TextSearchFileResult;
	readonly root: string | null;
	readonly rules: FilePathRules;
}

function FileRow({ file, focused, replace, root, rules, selected }: FileRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const name = filePathName(file.path, rules);
	const description = describeFileFolder(file.path, root, rules);
	const count = file.matches.length;
	return (
		<span
			className={styles['root']}
			data-actions={replace === null ? undefined : ''}
			data-focused={focused ? '' : undefined}
			data-selected={selected ? '' : undefined}
			title={file.path}
		>
			<SpokenName>
				{intl.formatMessage(fileSearchMessages.viewFileRow, {
					count,
					// VS Code names the folder of a file at the root as `dirname` does.
					folder: description === '' ? '.' : description,
					name,
				})}
			</SpokenName>
			<span aria-hidden='true' className={styles['label']}>
				<FileIcon name={name} path={file.path} />
				<span className={styles['name']}>{name}</span>
				{description === '' ? null : <span className={styles['description']}>{description}</span>}
			</span>
			<CountBadge
				count={count}
				title={intl.formatMessage(fileSearchMessages.viewFileMatches, { count })}
			/>
			<RowActions icon='replace-all' replace={replace} />
		</span>
	);
}

interface MatchRowProps extends RowStateProps {
	readonly match: TextSearchMatchRow;
	readonly replacement: TextSearchReplacement | null;
}

function MatchRow({ focused, match, replace, replacement, selected }: MatchRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { preview, range } = match;
	const [startLine, startColumn, endLine, endColumn] = range;
	const moreLines = endLine - startLine;
	const replaced = replacement?.textFor(match.matched, match.context) ?? null;
	const title = `${preview.fullBefore}${replaced ?? preview.inside}${preview.after}`
		.trim()
		.slice(0, TITLE_MAXIMUM);
	const text = match.line.slice(0, endColumn + 1 + NAME_TRAILING);
	return (
		<span
			className={styles['root']}
			data-actions={replace === null ? undefined : ''}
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
			<RowActions icon='replace' replace={replace} />
		</span>
	);
}

/**
 * One row of the results as VS Code's Search view draws it: a folder searched or Other files, with
 * the matches below it; a file with its icon, its folder and its matches; or a match's line with the
 * match highlighted, `+N` before it when it spans more lines, and while the replace box holds text,
 * the match struck through before what replaces it. While replace is active, a hovered, focused or
 * selected row shows its Replace or Replace All in place of its count. Each row's name is VS Code's.
 */
export function SearchResultRow({
	focused,
	item,
	replace,
	replacement,
	root,
	rules,
	selected,
}: SearchResultRowProps): ReactNode {
	switch (item.kind) {
		case 'group':
			return (
				<GroupRow
					focused={focused}
					group={item.group}
					replace={replace}
					root={root}
					rules={rules}
					selected={selected}
				/>
			);
		case 'file':
			return (
				<FileRow
					file={item.file}
					focused={focused}
					replace={replace}
					root={root}
					rules={rules}
					selected={selected}
				/>
			);
		case 'match':
			return (
				<MatchRow
					focused={focused}
					match={item.match}
					replace={replace}
					replacement={replacement}
					selected={selected}
				/>
			);
	}
}
