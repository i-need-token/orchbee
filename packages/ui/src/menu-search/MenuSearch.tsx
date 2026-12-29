import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
	type ReactNode,
} from 'react';

import { useFieldHoldsKeys } from './hooks/useFieldHoldsKeys';
import { useRowsPastEnds } from './hooks/useRowsPastEnds';
import styles from './MenuSearch.module.css';

interface MenuSearchProps {
	/** The matching menu rows. */
	readonly children: ReactNode;
	/** What the list says while no row matches. */
	readonly emptyLabel?: string | undefined;
	readonly label: string;
	readonly onQueryChange: (query: string) => void;
	readonly query: string;
}

const ROW = ':is([role="menuitem"], [role="menuitemradio"]):not([aria-disabled="true"])';

/**
 * The row Enter runs from the field: the first, or among values of which one is set, before anything
 * is typed, that one, so that Enter alone changes nothing.
 */
function aimedRow(listed: readonly HTMLElement[], query: string): HTMLElement | undefined {
	const [first] = listed;
	if (query !== '' || first?.getAttribute('role') !== 'menuitemradio') return first;
	return listed.find((row) => row.getAttribute('aria-checked') === 'true');
}

/**
 * Shows the row that is set, if any, in the middle of the list. It scrolls the list alone, so that the
 * field above it and what the menu has below it stay in sight.
 */
function showSetRow(list: HTMLElement): void {
	const row = list.querySelector('[role="menuitemradio"][aria-checked="true"]');
	if (row === null) return;
	const place = row.getBoundingClientRect();
	const room = list.getBoundingClientRect();
	list.scrollTop += place.top - room.top - (room.height - place.height) / 2;
}

/**
 * A search field heading a menu that lists a whole catalog. The field stays where it is and the rows
 * scroll below it, at the menu list length or in what room the menu has, open where the value that is
 * set stands, and from the first match on once something is typed. The field holds the keyboard, wherever the pointer rests in the menu: Enter runs the first
 * row, or the one that is set until something is typed, and the arrows move into the list from there.
 * A touch does not raise the on-screen keyboard.
 */
export function MenuSearch({
	children,
	emptyLabel,
	label,
	onQueryChange,
	query,
}: MenuSearchProps): ReactNode {
	const field = useRef<HTMLInputElement>(null);
	const results = useRef<HTMLDivElement>(null);
	/** How high the list was as the search began; null while nothing is typed. */
	const [searchedHeight, setSearchedHeight] = useState<number | null>(null);
	const rows = () => Array.from(results.current?.querySelectorAll<HTMLElement>(ROW) ?? []);
	useFieldHoldsKeys(field, results);
	useRowsPastEnds(results);
	useEffect(() => {
		// After the menu has placed itself and its own focus on opening.
		const frame = requestAnimationFrame(() => {
			if (results.current !== null) showSetRow(results.current);
			if (!window.matchMedia?.('(pointer: coarse)').matches) {
				field.current?.focus({ preventScroll: true });
			}
		});
		return () => cancelAnimationFrame(frame);
	}, []);
	useLayoutEffect(() => {
		const list = results.current;
		if (list === null) return;
		if (query === '') showSetRow(list);
		else list.scrollTop = 0;
	}, [query]);
	const onFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (!event.nativeEvent.isComposing) {
			if (event.key === 'Escape' || event.key === 'Tab') return;
			if (event.key === 'ArrowLeft' && query === '') return;
			if (event.key === 'Enter') {
				event.preventDefault();
				aimedRow(rows(), query)?.click();
			}
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				event.preventDefault();
				const listed = rows();
				const aimed = aimedRow(listed, query);
				const at = aimed === undefined ? -1 : listed.indexOf(aimed);
				// The aimed row already shows as current, so an arrow moves past it.
				const next = event.key === 'ArrowDown' ? (listed[at + 1] ?? aimed) : listed.at(at - 1);
				next?.focus();
			}
		}
		// The menu's own type-ahead and arrows must not act on what the field is editing.
		event.stopPropagation();
	};
	const onResultsKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key !== 'ArrowUp' || event.target !== rows()[0]) return;
		event.preventDefault();
		event.stopPropagation();
		field.current?.focus();
	};
	return (
		<div className={styles['root']}>
			<input
				ref={field}
				aria-label={label}
				autoComplete='off'
				className={styles['field']}
				placeholder={label}
				spellCheck={false}
				value={query}
				onChange={({ target }) => {
					if (target.value === '') setSearchedHeight(null);
					else if (query === '') setSearchedHeight(results.current?.offsetHeight ?? null);
					onQueryChange(target.value);
				}}
				onKeyDown={onFieldKeyDown}
			/>
			<div
				ref={results}
				className={styles['results']}
				style={
					{
						'--ob-comp-menu-search-list-height': `${String(searchedHeight ?? 0)}px`,
					} satisfies CSSProperties
				}
				tabIndex={-1}
				onKeyDown={onResultsKeyDown}
			>
				{emptyLabel === undefined ? children : <p className={styles['empty']}>{emptyLabel}</p>}
			</div>
		</div>
	);
}
