import { fileSearchMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { TextSearchInput } from '../../../model';
import type { TextSearchState } from '../../../text-search';
import styles from './SearchMessages.module.css';

interface SearchMessagesProps {
	/** VS Code's enable link, which turns Use Exclude Settings and Ignore Files back on and searches. */
	readonly onEnableExcludes: () => void;
	/** VS Code's Search again after a cancelled search. */
	readonly onSearchAgain: () => void;
	/** VS Code's Search again in all files, which empties files to include and exclude and searches. */
	readonly onSearchAgainInAllFiles: () => void;
	readonly state: TextSearchState;
}

interface SearchLinkProps {
	readonly children: ReactNode;
	readonly onPress: () => void;
	/** The tooltip VS Code gives a link whose words do not say all it does. */
	readonly tooltip?: string | undefined;
}

function SearchLink({ children, onPress, tooltip }: SearchLinkProps): ReactNode {
	const link = (
		<button className={styles['link']} type='button' onClick={onPress}>
			{children}
		</button>
	);
	if (tooltip === undefined) return link;
	return (
		<Tooltip>
			<TooltipTrigger render={link} />
			<TooltipContent side='bottom'>{tooltip}</TooltipContent>
		</Tooltip>
	);
}

/** Which of VS Code's no-results messages the boxes a search read call for. */
function noResultsMessage(searched: TextSearchInput): MessageDescriptor {
	if (searched.includes !== '' && searched.excludes !== '') {
		return fileSearchMessages.viewNoResultsIncludesExcludes;
	}
	if (searched.includes !== '') return fileSearchMessages.viewNoResultsIncludes;
	if (searched.excludes !== '') return fileSearchMessages.viewNoResultsExcludes;
	return fileSearchMessages.viewNoResults;
}

/**
 * VS Code's messages between the search widgets and the results: how many results the search found
 * while it finds any, and whether it disregarded the exclude settings and ignore files, or, once it
 * ends without any, that it found none or was cancelled, with the link that searches again. A search
 * that ends adds its warnings, and screen readers hear how it ended, as VS Code announces it. Once
 * rows are dismissed or replaced, only the count of what is left stays. After Replace All, what it
 * replaced shows alone until the next search.
 */
export function SearchMessages({
	onEnableExcludes,
	onSearchAgain,
	onSearchAgainInAllFiles,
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
		const count = intl.formatMessage(fileSearchMessages.viewResultCount, {
			files: fileCount,
			results: resultCount,
		});
		head =
			searched?.useExcludeSettings === false
				? intl.formatMessage(fileSearchMessages.viewResultCountExcludesDisabled, {
						count,
						enable: (chunks: readonly ReactNode[]) => (
							<SearchLink
								onPress={onEnableExcludes}
								tooltip={intl.formatMessage(fileSearchMessages.viewUseExcludeSettings)}
							>
								{chunks}
							</SearchLink>
						),
					})
				: count;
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
	const warnings: string[] = [];
	if (phase === 'complete' && replaced === null && !amended) {
		if (state.limitHit) warnings.push(intl.formatMessage(fileSearchMessages.viewLimitHit));
		if (state.omittedLongLines > 0) {
			warnings.push(
				intl.formatMessage(fileSearchMessages.viewOmittedLongLines, {
					count: state.omittedLongLines,
				}),
			);
		}
		for (const folder of state.symlinkLoops) {
			warnings.push(intl.formatMessage(fileSearchMessages.viewSymlinkLoops, { folder }));
		}
	}
	return (
		<>
			{head === null && warnings.length === 0 ? null : (
				<div className={styles['root']}>
					{head === null ? null : <p className={styles['head']}>{head}</p>}
					{warnings.map((warning) => (
						<p className={styles['warning']} key={warning}>
							<span className={styles['warningIcon']}>
								<ProductIcon name='warning' />
							</span>
							<span>{warning}</span>
						</p>
					))}
				</div>
			)}
			<div className={styles['liveRegion']} role='status'>
				{announcement}
			</div>
		</>
	);
}
