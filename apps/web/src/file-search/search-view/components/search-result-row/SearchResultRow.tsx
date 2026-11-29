import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import { filePathKey, filePathName, type FilePathRules } from '../../../../file-session';
import { describeFileFolder } from '../../../model';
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

interface SearchResultRowProps {
	readonly item: Exclude<SearchTreeItem, { readonly kind: 'input' }>;
	/** The root the search searched, which file folders are told relative to. */
	readonly root: string | null;
	readonly rules: FilePathRules;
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

interface GroupRowProps {
	readonly group: TextSearchGroup;
	readonly root: string | null;
	readonly rules: FilePathRules;
}

function GroupRow({ group, root, rules }: GroupRowProps): ReactNode {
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
		<span className={styles['root']} title={folder ?? undefined}>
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
		</span>
	);
}

interface FileRowProps {
	readonly file: TextSearchFileResult;
	readonly root: string | null;
	readonly rules: FilePathRules;
}

function FileRow({ file, root, rules }: FileRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const name = filePathName(file.path, rules);
	const description = describeFileFolder(file.path, root, rules);
	const count = file.matches.length;
	return (
		<span className={styles['root']} title={file.path}>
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
		</span>
	);
}

interface MatchRowProps {
	readonly match: TextSearchMatchRow;
}

function MatchRow({ match }: MatchRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { preview, range } = match;
	const [startLine, startColumn, endLine, endColumn] = range;
	const moreLines = endLine - startLine;
	const title = `${preview.fullBefore}${preview.inside}${preview.after}`
		.trim()
		.slice(0, TITLE_MAXIMUM);
	return (
		<span className={styles['root']}>
			<SpokenName>
				{intl.formatMessage(fileSearchMessages.viewMatchRow, {
					column: startColumn + 1,
					match: preview.inside,
					text: match.line.slice(0, endColumn + 1 + NAME_TRAILING),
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
				<span className={styles['inside']}>{preview.inside}</span>
				{preview.after}
			</span>
		</span>
	);
}

/**
 * One row of the results as VS Code's Search view draws it: a folder searched or Other files, with
 * the matches below it; a file with its icon, its folder and its matches; or a match's line with the
 * match highlighted, `+N` before it when it spans more lines. Each row's name is VS Code's.
 */
export function SearchResultRow({ item, root, rules }: SearchResultRowProps): ReactNode {
	switch (item.kind) {
		case 'group':
			return <GroupRow group={item.group} root={root} rules={rules} />;
		case 'file':
			return <FileRow file={item.file} root={root} rules={rules} />;
		case 'match':
			return <MatchRow match={item.match} />;
	}
}
