import { fileSearchMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { useState, type ReactNode } from 'react';

import type { TextSearchInput } from '../../../model';
import { SearchLink, SearchWarnings } from '../../../search-widgets';
import type { TextSearchState } from '../../../text-search';
import styles from './SearchMessages.module.css';

interface SearchMessagesProps {
	/** VS Code's enable link, which turns Use Exclude Settings and Ignore Files back on and searches. */
	readonly onEnableExcludes: () => void;
	/** VS Code's Open in editor, which runs the search again in a search editor. */
	readonly onOpenInEditor: () => void;
	/** VS Code's Search again after a cancelled search. */
	readonly onSearchAgain: () => void;
	/**
	 * VS Code's Search again in all files, which empties files to include and exclude, no longer keeps to
	 * changed files or open editors, and searches.
	 */
	readonly onSearchAgainInAllFiles: () => void;
	/** VS Code's disable link, which no longer keeps to open editors and searches. */
	readonly onSearchInWorkspace: () => void;
	/** The key that opens the results in a search editor; undefined for none. */
	readonly openInEditorKey: string | undefined;
	readonly state: TextSearchState;
}

/** Which of VS Code's no-results messages the boxes a search read call for. */
function noResultsMessage({ excludes, includes, only }: TextSearchInput): MessageDescriptor {
	const open = only === 'open-editors';
	if (includes !== '' && excludes !== '') {
		return open
			? fileSearchMessages.viewNoOpenEditorResultsIncludesExcludes
			: fileSearchMessages.viewNoResultsIncludesExcludes;
	}
	if (includes !== '') {
		return open
			? fileSearchMessages.viewNoOpenEditorResultsIncludes
			: fileSearchMessages.viewNoResultsIncludes;
	}
	if (excludes !== '') {
		return open
			? fileSearchMessages.viewNoOpenEditorResultsExcludes
			: fileSearchMessages.viewNoResultsExcludes;
	}
	return open ? fileSearchMessages.viewNoOpenEditorResults : fileSearchMessages.viewNoResults;
}

/**
 * VS Code's messages between the search widgets and the results: how many results the search found
 * while it finds any, whether it disregarded the exclude settings and ignore files or kept to open
 * editors, and the link that opens them in a search editor, or, once it ends without any, that it
 * found none or was cancelled, with the link that searches again. A search that ends adds its warnings,
 * and screen readers hear how it ended once, as VS Code announces it. Once rows are dismissed or
 * replaced, only the count of what is left stays. After Replace All, what it replaced shows alone until
 * the next search.
 */
export function SearchMessages({
	onEnableExcludes,
	onOpenInEditor,
	onSearchAgain,
	onSearchAgainInAllFiles,
	onSearchInWorkspace,
	openInEditorKey,
	state,
}: SearchMessagesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { amended, fileCount, phase, replaced, resultCount, searched } = state;
	const plain = (chunks: readonly ReactNode[]): ReactNode => chunks;
	let head: ReactNode = null;
	let announcement: ReactNode = null;
	if (replaced !== null) {
		// What Replace All replaced takes the place of every other message, as VS Code's does.
		const values = {
			files: replaced.files,
			occurrences: replaced.occurrences,
			replacement: replaced.pattern,
		};
		head = intl.formatMessage(
			replaced.pattern === ''
				? fileSearchMessages.viewReplaced
				: fileSearchMessages.viewReplacedWith,
			values,
		);
		announcement = head;
	} else if (fileCount > 0) {
		let count: ReactNode = intl.formatMessage(fileSearchMessages.viewResultCount, {
			files: fileCount,
			results: resultCount,
		});
		if (searched?.useExcludeSettings === false) {
			count = intl.formatMessage(fileSearchMessages.viewResultCountExcludesDisabled, {
				count,
				enable: (chunks: readonly ReactNode[]) => (
					<SearchLink
						onPress={onEnableExcludes}
						tooltip={intl.formatMessage(fileSearchMessages.viewUseExcludeSettings)}
					>
						{chunks}
					</SearchLink>
				),
			});
		}
		if (searched?.only === 'open-editors') {
			count = intl.formatMessage(fileSearchMessages.viewResultCountOnlyOpenEditors, {
				count,
				disable: (chunks: readonly ReactNode[]) => (
					<SearchLink
						onPress={onSearchInWorkspace}
						tooltip={intl.formatMessage(fileSearchMessages.viewSearchInWorkspace)}
					>
						{chunks}
					</SearchLink>
				),
			});
		}
		head = (
			<>
				{count}
				{' - '}
				<SearchLink
					keyLabel={openInEditorKey}
					onPress={onOpenInEditor}
					tooltip={intl.formatMessage(fileSearchMessages.editorCopyToEditor)}
				>
					{intl.formatMessage(fileSearchMessages.editorOpenInEditor)}
				</SearchLink>
			</>
		);
		if (!amended && (phase === 'complete' || phase === 'cancelled')) {
			announcement = intl.formatMessage(fileSearchMessages.viewSearchReturned, {
				files: fileCount,
				results: resultCount,
			});
		}
	} else if (amended) {
		// VS Code says nothing more once every result was dismissed or replaced.
	} else if (phase === 'cancelled') {
		head = intl.formatMessage(fileSearchMessages.viewCancelled, {
			again: (chunks: readonly ReactNode[]) => (
				<SearchLink onPress={onSearchAgain}>{chunks}</SearchLink>
			),
		});
		announcement = intl.formatMessage(fileSearchMessages.viewCancelled, { again: plain });
	} else if (phase === 'complete' && searched !== null) {
		const message = noResultsMessage(searched);
		const values = { excludes: searched.excludes, includes: searched.includes };
		head = intl.formatMessage(message, {
			...values,
			again: (chunks: readonly ReactNode[]) => (
				<SearchLink onPress={onSearchAgainInAllFiles}>{chunks}</SearchLink>
			),
		});
		announcement = intl.formatMessage(message, { ...values, again: plain });
	}
	// How a search ended before the view showed again was told then, and nobody asked for one that its
	// boxes ran by themselves.
	const end = announcement === null ? null : (replaced ?? state.serial);
	const [told, setTold] = useState(end);
	if (told !== null && told !== end) setTold(null);
	if ((told !== null && told === end) || (state.reopened && replaced === null)) announcement = null;
	// What the last search left out shows until rows are dismissed or replaced.
	const warned =
		phase === 'complete' &&
		replaced === null &&
		!amended &&
		(state.limitHit || state.omittedLongLines > 0 || state.symlinkLoops.length > 0);
	return (
		<>
			{head === null && !warned ? null : (
				<div className={styles['root']}>
					{head === null ? null : <p className={styles['head']}>{head}</p>}
					{warned ? (
						<SearchWarnings
							limitHit={state.limitHit}
							omittedLongLines={state.omittedLongLines}
							symlinkLoops={state.symlinkLoops}
						/>
					) : null}
				</div>
			)}
			<div className={styles['liveRegion']} role='status'>
				{announcement}
			</div>
		</>
	);
}
