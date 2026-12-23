import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuShortcut,
	ProductIcon,
	type ProductIconName,
} from '@orchbee/ui/components';
import { useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

import type { GitGraphModel, GraphFindState } from '../../../../model/GitGraphModel';
import { GRAPH_FILTERS, withGraphFilter, type GraphFilter } from '../../../../model/graph-find';
import { GitGraphField } from '../../../git-graph-field/GitGraphField';
import { GitGraphTool } from '../../../git-graph-tool/GitGraphTool';
import styles from './GitGraphSearch.module.css';

interface GitGraphSearchProps {
	readonly field: RefObject<HTMLInputElement | null>;
	readonly find: GraphFindState | null;
	/** Whether a session can search the history now; what it did not get to waits for one. */
	readonly live: boolean;
	readonly model: GitGraphModel;
	/** Leaves the field for the rows. */
	readonly onLeave: () => void;
}

const FILTERS: Readonly<
	Record<
		GraphFilter,
		{ readonly icon: ProductIconName; readonly label: typeof gitGraphMessages.filterAuthor }
	>
> = {
	after: { icon: 'history', label: gitGraphMessages.filterAfter },
	author: { icon: 'account', label: gitGraphMessages.filterAuthor },
	before: { icon: 'history', label: gitGraphMessages.filterBefore },
	file: { icon: 'file', label: gitGraphMessages.filterFile },
};

/** What a filter starts out as: a date a month back or today, which shows how one is written. */
function firstValue(filter: GraphFilter): string {
	if (filter === 'author' || filter === 'file') return '';
	const date = new Date();
	if (filter === 'after') date.setMonth(date.getMonth() - 1);
	const part = (value: number): string => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}`;
}

/** How far a search got, in a few digits beside what was typed. */
function progressOf(intl: IntlShape, find: GraphFindState, live: boolean): string {
	const { at, busy, error, rows } = find;
	const count = rows.length;
	// More may come while it searches, and may be left where it could not go on.
	const more = find.more || busy || error !== null;
	if (count > 0) return intl.formatMessage(gitGraphMessages.findCount, { at: at + 1, count, more });
	if (error !== null) return intl.formatMessage(gitGraphMessages.findFailed);
	if (!busy) return intl.formatMessage(gitGraphMessages.findNone);
	return live ? intl.formatMessage(gitGraphMessages.findBusy) : '';
}

/** The search of the whole history: what is typed, how much it found, and the way through it. */
export function GitGraphSearch({
	field,
	find,
	live,
	model,
	onLeave,
}: GitGraphSearchProps): ReactNode {
	const intl = useOrchbeeIntl();
	/** The filter chosen in the menu, whose value is to be typed once the menu closed. */
	const chosen = useRef<GraphFilter | null>(null);
	const typed = find?.typed ?? '';
	const searching = find?.asks === true;
	const none = !searching || find.rows.length === 0;
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === 'Enter' || event.key === 'F3') {
			event.preventDefault();
			model.step(event.shiftKey ? -1 : 1);
		} else if (event.key === 'Escape' || event.key === 'ArrowDown') {
			event.preventDefault();
			event.stopPropagation();
			onLeave();
		}
	});
	/** Writes the filter chosen into the field and leaves its value marked, ready to be typed over. */
	const typeFilter = useMemoizedFn((): HTMLElement | false => {
		const filter = chosen.current;
		const input = field.current;
		chosen.current = null;
		if (filter === null || input === null) return false;
		const { from, text, to } = withGraphFilter(typed, filter, firstValue(filter));
		model.find(text);
		// The field shows the text once the model's change is drawn.
		requestAnimationFrame(() => {
			input.focus();
			input.setSelectionRange(from, to);
		});
		return false;
	});
	return (
		<div className={styles['root']} role='search'>
			<GitGraphField
				icon='search'
				label={intl.formatMessage(gitGraphMessages.searchHint)}
				placeholder={intl.formatMessage(gitGraphMessages.search)}
				reference={field}
				value={typed}
				onChange={(text) => model.find(text)}
				onKeyDown={onKeyDown}
			>
				{searching ? (
					<>
						<output className={styles['count']}>{progressOf(intl, find, live)}</output>
						<GitGraphTool
							icon='list-filter'
							inField
							label={intl.formatMessage(gitGraphMessages.findOnly)}
							pressed={find.only}
							onClick={() => model.showOnlyFound(!find.only)}
						/>
					</>
				) : (
					<DropdownMenu>
						<GitGraphTool
							icon='filter'
							inField
							label={intl.formatMessage(gitGraphMessages.searchFilters)}
							opensMenu
						/>
						<DropdownMenuContent align='end' finalFocus={typeFilter}>
							{GRAPH_FILTERS.map((filter) => (
								<DropdownMenuItem
									key={filter}
									onClick={() => {
										chosen.current = filter;
									}}
								>
									<ProductIcon name={FILTERS[filter].icon} size='menu-leading' />
									{intl.formatMessage(FILTERS[filter].label)}
									<DropdownMenuShortcut className={styles['token']}>{filter}:</DropdownMenuShortcut>
								</DropdownMenuItem>
							))}
						</DropdownMenuContent>
					</DropdownMenu>
				)}
			</GitGraphField>
			{searching ? (
				<>
					<GitGraphTool
						disabled={none}
						icon='arrow-up'
						label={intl.formatMessage(gitGraphMessages.findPrevious)}
						onClick={() => model.step(-1)}
					/>
					<GitGraphTool
						disabled={none}
						icon='arrow-down'
						label={intl.formatMessage(gitGraphMessages.findNext)}
						onClick={() => model.step(1)}
					/>
				</>
			) : null}
		</div>
	);
}
