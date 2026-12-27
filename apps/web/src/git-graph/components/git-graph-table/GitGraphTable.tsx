import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import {
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	type RefObject,
} from 'react';

import { GRAPH_COLORS } from '../../graph/graph-colors';
import { graphWidth, type GraphMark } from '../../graph/graph-drawing';
import { GRAPH_CHUNK } from '../../graph/graph-layout';
import { GRAPH_LINE, GRAPH_ROW } from '../../graph/graph-row-places';
import { childRow, extraShown, NO_ROW, UNCOMMITTED } from '../../graph/graph-rows';
import { useGraphDrops } from '../../hooks/useGraphDrops';
import { useGraphMenu } from '../../hooks/useGraphMenu';
import { useMeasuredWidth } from '../../hooks/useMeasuredWidth';
import { useTextWidth } from '../../hooks/useTextWidth';
import type { GitGraphModel, GitGraphState } from '../../model/GitGraphModel';
import type { GraphColumns } from '../../model/graph-columns';
import { rowKeyAt, rowOfKey, rowTarget } from '../../model/graph-row-keys';
import type { GraphExtra, ShownHistory } from '../../model/shown-history';
import type { GraphMenuGroup, GraphMenuTarget } from '../../types/graph-menu';
import { columnChoices } from '../../utils/columnChoices';
import { graphRoom } from '../../utils/graphRoom';
import { NO_LABELS } from '../../utils/label-lines';
import { columnsBeside, placeGraphRows } from '../../utils/placed-graph-rows';
import { changesCounted, worktreeName } from '../../utils/worktree-text';
import { GitGraphMenu } from '../git-graph-menu/GitGraphMenu';
import { GitGraphNotice } from '../git-graph-notice/GitGraphNotice';
import { GitGraphColumnsMenu } from './components/git-graph-columns-menu/GitGraphColumnsMenu';
import { GitGraphEnd } from './components/git-graph-end/GitGraphEnd';
import { GitGraphLines } from './components/git-graph-lines/GitGraphLines';
import { GitGraphRow, type GraphRowContent } from './components/git-graph-row/GitGraphRow';
import styles from './GitGraphTable.module.css';
import { useGraphRowDrag } from './hooks/useGraphRowDrag';
import { useGraphRowRange } from './hooks/useGraphRowRange';
import { hitLabel, hitLabelsButton, hitMenuButton, hitRow } from './utils/graph-row-hit';

interface GitGraphTableProps {
	readonly history: ShownHistory;
	readonly menuOf: (target: GraphMenuTarget) => readonly GraphMenuGroup[];
	readonly model: GitGraphModel;
	/** The time dates are told from. */
	readonly now: number;
	/** Goes on to what the row chosen changed. */
	readonly onOpen: () => void;
	/** Shows what there is to commit. */
	readonly onShowChanges: () => void;
	/** Switches to a branch, by its full name. */
	readonly onSwitch: (reference: string) => void;
	/** Holds the list, which takes the keys. */
	readonly reference: RefObject<HTMLDivElement | null>;
	readonly state: GitGraphState;
}

/** How many rows around the ones in sight are read ahead. */
const AHEAD = 96;
/** How long scrolling rests before the rows in sight are read. */
const READ_DELAY_MS = 24;
/** Where a row that was out of sight shows, as a part of the list's height. */
const REVEALED_AT = 0.35;
/** The widths of the columns beside the message. */
const AUTHOR = '8.5rem';
const DATE = '6rem';
const COMMIT = '4.5rem';

function columnsTemplate({ author, commit, date }: GraphColumns): string {
	return [
		'minmax(0, 1fr)',
		...(author ? [AUTHOR] : []),
		...(date ? [DATE] : []),
		...(commit ? [COMMIT] : []),
	].join(' ');
}

function extraContent(extra: GraphExtra | undefined): GraphRowContent {
	if (extra?.kind === 'stash') {
		const { message, timeMs } = extra.stash;
		return { kind: 'stash', message, timeMs };
	}
	const { branch = null, changes = null, path = '' } = extra?.worktree ?? {};
	return {
		count: changesCounted(changes),
		kind: 'worktree',
		name: worktreeName({ branch, path }),
	};
}

/** The row of the commit checked out. */
function headRowOf(history: ShownHistory): number {
	const { commit } = history.graph.head;
	return commit === null ? NO_ROW : rowOfKey(history, commit);
}

/** What stands for each row on the lines. */
function marksOf(history: ShownHistory): (row: number) => GraphMark {
	const { extras, rows } = history;
	const { folded, parentStarts, shows } = rows;
	const headRow = headRowOf(history);
	return (row) => {
		const what = shows[row] ?? UNCOMMITTED;
		if (what === UNCOMMITTED) return 'uncommitted';
		const extra = extraShown(what);
		if (extra !== null) return extras[extra]?.kind === 'stash' ? 'stash' : 'uncommitted';
		if (row === headRow) return 'head';
		const joins = (parentStarts[row + 1] ?? 0) - (parentStarts[row] ?? 0) > 1;
		return joins || folded[row] === 1 ? 'merge' : 'commit';
	};
}

/** What a row shows, from the history and what was read of its commit. */
function contentOf(
	{ extras, graph, index, rows }: ShownHistory,
	{ summaries }: GitGraphModel,
	{ summary }: GitGraphState,
	row: number,
): GraphRowContent {
	const what = rows.shows[row] ?? UNCOMMITTED;
	if (what === UNCOMMITTED) return { count: changesCounted(summary?.counts), kind: 'uncommitted' };
	const extra = extraShown(what);
	if (extra !== null) return extraContent(extras[extra]);
	const commit = index.nameOf(what);
	const { parentStarts } = graph.commits;
	return {
		commit,
		folded: rows.folded[row] === 1,
		kind: 'commit',
		merge: (parentStarts[what + 1] ?? 0) - (parentStarts[what] ?? 0) > 1,
		summary: summaries.of(commit) ?? (summaries.isMissing(commit) ? null : undefined),
	};
}

/** The history as a list: the graph's lines beside what each commit says. */
export function GitGraphTable({
	history,
	menuOf,
	model,
	now,
	onOpen,
	onShowChanges,
	onSwitch,
	reference: scroller,
	state,
}: GitGraphTableProps): ReactNode {
	const intl = useOrchbeeIntl();
	const id = useId();
	const { layout, rows } = history;
	const { count } = rows;
	const header = useRef<HTMLDivElement>(null);
	// The list gives way to a notice while there is no row to show, and is another element once it is
	// back, whose width and font are then read anew.
	const listed = count > 0;
	const width = useMeasuredWidth(scroller, listed);
	const { columns, lanes, message } = graphRoom(width, state.columns);
	// The header's words are set in the font the labels have.
	const textWidth = useTextWidth(header, listed);
	/** The commits that show all their labels because someone asked, though they take many lines. */
	const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(() => new Set());
	const less = intl.formatMessage(gitGraphMessages.fewerLabels);
	const { labels, places } = useMemo(
		() => placeGraphRows({ history, less, room: message, textWidth, unfolded }),
		[history, less, message, textWidth, unfolded],
	);
	const menu = useGraphMenu(scroller);
	useLayoutEffect(() => {
		model.setLanes(lanes);
	}, [lanes, model]);
	// The view's menu says which of the columns left on have no room, which only a list that is drawn
	// and knows its width can tell.
	const listShows = listed && width > 0;
	const { author: authorShown, commit: commitShown, date: dateShown } = columns;
	useLayoutEffect(() => {
		model.setColumnsShown(
			listShows ? { author: authorShown, commit: commitShown, date: dateShown } : null,
		);
	}, [authorShown, commitShown, dateShown, listShows, model]);
	useLayoutEffect(() => () => model.setColumnsShown(null), [model]);
	const { find, selection } = state;
	const activeRow = selection.active === null ? NO_ROW : rowOfKey(history, selection.active);
	const { followPlaced, followScroll, range } = useGraphRowRange(scroller, places, activeRow);
	useSyncExternalStore(model.summaries.subscribe, model.summaries.version);
	// Rows step back beside matches, and all of them until there is one where only matches are to show.
	const finding = find !== null && (find.rows.length > 0 || (find.only && find.busy));
	const chosen = useMemo(() => new Set(selection.chosen), [selection]);
	const matches = useMemo(() => new Set(find?.rows ?? []), [find]);
	const headRow = headRowOf(history);
	// The lines are drawn with it, so it has to be the one of the history they are drawn from.
	const markOf = useMemo(() => marksOf(history), [history]);

	const rememberPlace = useMemoizedFn((element: HTMLElement) => {
		const row = places.rowAt(element.scrollTop);
		const key = element.scrollTop < 1 ? null : rowKeyAt(history, row);
		model.scrolled = { key, past: key === null ? 0 : element.scrollTop - places.top(row) };
	});
	const onScroll = useMemoizedFn(() => {
		const element = scroller.current;
		if (element === null) return;
		followScroll();
		rememberPlace(element);
		// The header draws its line only over rows that went out of sight beneath it.
		element.toggleAttribute('data-scrolled', element.scrollTop >= 1);
	});
	// The row at the top stays there as the history moves above it, as labels take more or fewer lines,
	// and as the view comes back.
	useLayoutEffect(() => {
		const element = scroller.current;
		if (element === null) return;
		const { scrolled } = model;
		if (scrolled === null) {
			// At first the commit checked out is in sight, wherever it is.
			if (places.top(headRow + 1) + GRAPH_ROW > element.clientHeight) {
				element.scrollTop = places.top(headRow) - element.clientHeight * REVEALED_AT;
			}
			rememberPlace(element);
		} else if (scrolled.key !== null) {
			const row = rowOfKey(history, scrolled.key);
			if (row !== NO_ROW) {
				element.scrollTop = places.top(row) + Math.min(scrolled.past, places.height(row) - 1);
			}
		}
		followPlaced();
	}, [followPlaced, headRow, history, model, places, rememberPlace, scroller]);

	// A row to show comes into sight once it is drawn: what shows may have changed along with it.
	useLayoutEffect(() => {
		const element = scroller.current;
		const key = element === null ? null : model.takeReveal();
		if (element === null || key === null) return;
		const row = rowOfKey(history, key);
		if (row === NO_ROW) return;
		const top = places.top(row);
		const height = element.clientHeight;
		const { scrollTop } = element;
		if (top >= scrollTop && places.top(row + 1) + GRAPH_ROW <= scrollTop + height) return;
		element.scrollTop = top - height * REVEALED_AT;
		rememberPlace(element);
		followPlaced();
	}, [followPlaced, history, model, places, rememberPlace, scroller, state]);

	useEffect(() => {
		const { index, rows: shown } = history;
		const timer = setTimeout(() => {
			const wanted: string[] = [];
			const want = (from: number, to: number): void => {
				for (let row = Math.max(from, 0); row < Math.min(to, shown.count); row += 1) {
					const what = shown.shows[row] ?? UNCOMMITTED;
					if (what >= 0) wanted.push(index.nameOf(what));
				}
			};
			want(range.first, range.last);
			want(range.last, range.last + AHEAD);
			want(range.first - AHEAD, range.first);
			model.summaries.want(wanted);
		}, READ_DELAY_MS);
		return () => clearTimeout(timer);
	}, [history, model, range]);

	/** The commits that go together with a row's: the whole choice it is part of, or its own. */
	const commitsWith = (key: string): readonly string[] =>
		chosen.has(key)
			? selection.chosen
					.filter((each) => rowTarget(each).kind === 'commit')
					.sort((one, other) => rowOfKey(history, one) - rowOfKey(history, other))
			: [key];
	/** What a menu asked on a row is about: its label, the whole choice it is part of, or itself. */
	const targetAt = (key: string, target: EventTarget): GraphMenuTarget => {
		const name = hitLabel(target);
		if (name !== null) return { kind: 'reference', name };
		const commits = commitsWith(key);
		return commits.length > 1 ? { commits, kind: 'commits' } : rowTarget(key);
	};
	const drops = useGraphDrops(model, menu, menuOf);
	const drag = useGraphRowDrag({
		commitsWith,
		drops,
		history,
		listed,
		model,
		scroller,
	});
	/** Asks for a menu as a right-click below this element does. */
	const askMenu = (element: Element): void => {
		const { bottom, left } = element.getBoundingClientRect();
		element.dispatchEvent(
			new window.MouseEvent('contextmenu', {
				bubbles: true,
				cancelable: true,
				clientX: left,
				clientY: bottom,
			}),
		);
	};
	/** Shows all labels of a commit that has very many, or a few of them again. */
	const toggleLabels = (commit: string): void => {
		const element = scroller.current;
		const next = new Set(unfolded);
		if (!next.delete(commit)) next.add(commit);
		else if (element !== null && places.top(rowOfKey(history, commit)) < element.scrollTop) {
			// It would be out of sight, now that it is shorter.
			model.scrolled = { key: commit, past: 0 };
		}
		setUnfolded(next);
	};
	const onClick = (event: MouseEvent): void => {
		const button = hitMenuButton(event.target);
		if (button !== null) {
			askMenu(button);
			return;
		}
		const key = hitRow(history, event.target);
		if (key === null) return;
		if (hitLabelsButton(event.target)) {
			toggleLabels(key);
			return;
		}
		if (event.shiftKey) model.choose(key, 'range');
		else model.choose(key, event.ctrlKey || event.metaKey ? 'toggle' : 'only');
	};
	const move = (to: number, extend: boolean): void => {
		const key = rowKeyAt(history, Math.min(Math.max(to, 0), count - 1));
		if (key === null) return;
		model.choose(key, extend ? 'range' : 'only');
		const element = scroller.current;
		const row = rowOfKey(history, key);
		if (element === null) return;
		const top = places.top(row);
		// The rows stand below a header as high as a line of them.
		const end = places.top(row + 1) + GRAPH_ROW;
		if (top < element.scrollTop) element.scrollTop = top;
		else if (end > element.scrollTop + element.clientHeight) {
			element.scrollTop = Math.min(top, end - element.clientHeight);
		}
	};
	/** Goes to the commit this one was made on, or to one made on it. */
	const walk = (direction: 'child' | 'parent'): void => {
		if (activeRow === NO_ROW) return;
		const { parents, parentStarts } = rows;
		const start = parentStarts[activeRow] ?? 0;
		if (direction === 'parent') {
			const parent = start < (parentStarts[activeRow + 1] ?? 0) ? parents[start] : NO_ROW;
			if (parent !== undefined && parent !== NO_ROW) move(parent, false);
			return;
		}
		const child = childRow(rows, activeRow);
		if (child !== NO_ROW) move(child, false);
	};
	const onKeyDown = (event: KeyboardEvent): void => {
		const asksMenu = event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
		if (asksMenu && selection.active !== null) {
			event.preventDefault();
			const button = scroller.current?.querySelector(`[data-row='${activeRow}']`);
			if (button !== null && button !== undefined) askMenu(button);
			return;
		}
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const page = (scroller.current?.clientHeight ?? 0) - 2 * GRAPH_ROW;
		const from = places.top(Math.max(activeRow, 0));
		switch (event.key) {
			case 'ArrowDown':
				move(activeRow + 1, event.shiftKey);
				break;
			case 'ArrowUp':
				move(activeRow === NO_ROW ? 0 : activeRow - 1, event.shiftKey);
				break;
			case 'PageDown':
				move(Math.max(places.rowAt(from + page), activeRow + 1), event.shiftKey);
				break;
			case 'PageUp':
				move(Math.min(places.rowAt(from - page), activeRow - 1), event.shiftKey);
				break;
			case 'Home':
				move(0, event.shiftKey);
				break;
			case 'End':
				move(count - 1, event.shiftKey);
				break;
			case 'ArrowLeft':
				walk('child');
				break;
			case 'ArrowRight':
				walk('parent');
				break;
			case 'Enter':
				if (selection.active === null) return;
				onOpen();
				break;
			case 'Escape':
				if (selection.chosen.length === 0) return;
				model.clearSelection();
				break;
			default:
				return;
		}
		event.preventDefault();
	};
	const onFollow = useMemoizedFn((leads: readonly number[]) => {
		const row = leads.at(-1);
		const key = row === undefined ? null : rowKeyAt(history, row);
		if (key !== null) model.goToRow(key);
	});

	const drawn: ReactNode[] = [];
	for (let row = range.first; row < Math.min(range.last, count); row += 1) {
		const key = rowKeyAt(history, row);
		if (key === null) continue;
		const content = contentOf(history, model, state, row);
		const merge = content.kind === 'commit' && content.merge;
		drawn.push(
			<GitGraphRow
				active={key === selection.active}
				chosen={chosen.has(key)}
				color={GRAPH_COLORS[layout.colors[row] ?? 0] ?? 'current'}
				columns={columns}
				content={content}
				drop={drag.place?.key === key ? (drag.place.label ?? 'commit') : null}
				head={row === headRow}
				id={`${id}-${key}`}
				key={key}
				labels={labels.get(row) ?? NO_LABELS}
				lines={columnsBeside(history, row)}
				menuOpen={menu.on === key}
				now={now}
				quiet={finding ? !matches.has(row) : merge}
				row={row}
				start={places.top(row)}
			/>,
		);
	}
	const chunks: ReactNode[] = [];
	for (
		let chunk = Math.floor(range.first / GRAPH_CHUNK);
		chunk * GRAPH_CHUNK < Math.min(range.last, count);
		chunk += 1
	) {
		chunks.push(
			<GitGraphLines
				chunk={chunk}
				history={history}
				key={chunk}
				markOf={markOf}
				places={places}
				onFollow={onFollow}
			/>,
		);
	}
	const older = model.older();
	const list = (
		<div
			aria-activedescendant={selection.active === null ? undefined : `${id}-${selection.active}`}
			aria-label={intl.formatMessage(gitGraphMessages.commits)}
			aria-multiselectable
			aria-rowcount={count}
			className={styles['root']}
			ref={scroller}
			role='grid'
			style={{
				'--ob-comp-git-graph-columns': columnsTemplate(columns),
				'--ob-comp-git-graph-content-size': `${places.top(count)}px`,
				'--ob-comp-git-graph-line-size': `${GRAPH_LINE}px`,
				'--ob-comp-git-graph-lines-size': `${graphWidth(layout.usualWidth)}px`,
				'--ob-comp-git-graph-row-size': `${GRAPH_ROW}px`,
			}}
			tabIndex={0}
			onClick={onClick}
			onContextMenu={({ target }) => {
				const key = hitRow(history, target);
				if (key === null) menu.show([]);
				else menu.show(menuOf(targetAt(key, target)), key);
			}}
			onDoubleClick={({ target }) => {
				const name = hitLabel(target);
				if (name !== null) onSwitch(name);
			}}
			onKeyDown={onKeyDown}
			onMouseDown={(event) => {
				// The browser would select the text beside the list along with the rows in between, and
				// give the keys to a button that goes as it is pressed.
				if (!event.shiftKey && !hitLabelsButton(event.target)) return;
				event.preventDefault();
				event.currentTarget.focus({ preventScroll: true });
			}}
			onPointerDown={drag.onPointerDown}
			onScroll={onScroll}
		>
			<GitGraphColumnsMenu
				choices={columnChoices(intl, state.columns, columns)}
				headings={
					<div className={styles['header']} role='row'>
						<span className={styles['subject']} role='columnheader'>
							{intl.formatMessage(gitGraphMessages.columnMessage)}
						</span>
						{columns.author ? (
							<span role='columnheader'>{intl.formatMessage(gitGraphMessages.columnAuthor)}</span>
						) : null}
						{columns.date ? (
							<span role='columnheader'>{intl.formatMessage(gitGraphMessages.columnDate)}</span>
						) : null}
						{columns.commit ? (
							<span role='columnheader'>{intl.formatMessage(gitGraphMessages.columnCommit)}</span>
						) : null}
					</div>
				}
				list={scroller}
				reference={header}
				onChange={(change) => model.setColumns(change)}
			/>
			<div className={styles['content']}>
				{drawn}
				{chunks}
			</div>
			<GitGraphEnd
				count={history.graph.commits.count}
				matches={find?.only === true && find.more ? find.rows.length : null}
				older={older !== null}
				shallow={history.graph.shallow}
				onOlder={older === 'readable' ? () => model.readOlder() : null}
			/>
		</div>
	);
	if (count === 0 && find?.only === true && find.asks) {
		if (find.busy) return <GitGraphNotice title={intl.formatMessage(gitGraphMessages.findBusy)} />;
		return find.error !== null ? (
			<GitGraphNotice
				detail={find.error.detail ?? undefined}
				title={intl.formatMessage(gitGraphMessages.findFailed)}
			>
				<Button size='sm' variant='secondary' onClick={() => model.findAgain()}>
					{intl.formatMessage(gitGraphMessages.retry)}
				</Button>
			</GitGraphNotice>
		) : (
			<GitGraphNotice title={intl.formatMessage(gitGraphMessages.onlyNone)}>
				<Button size='sm' variant='secondary' onClick={() => model.showOnlyFound(false)}>
					{intl.formatMessage(gitGraphMessages.onlyEnd)}
				</Button>
			</GitGraphNotice>
		);
	}
	if (count === 0) {
		return history.graph.commits.count === 0 ? (
			<GitGraphNotice
				detail={intl.formatMessage(gitGraphMessages.emptyHint)}
				title={intl.formatMessage(gitGraphMessages.empty)}
			>
				<Button size='sm' variant='secondary' onClick={onShowChanges}>
					{intl.formatMessage(gitGraphMessages.openSourceControl)}
				</Button>
			</GitGraphNotice>
		) : (
			<GitGraphNotice title={intl.formatMessage(gitGraphMessages.nothingShown)}>
				<Button size='sm' variant='secondary' onClick={() => model.showEverything()}>
					{intl.formatMessage(gitGraphMessages.scopeEnd)}
				</Button>
			</GitGraphNotice>
		);
	}
	return <GitGraphMenu menu={menu}>{list}</GitGraphMenu>;
}
