import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
	type ReactNode,
} from 'react';

import { usePopupCollisionPadding } from '../popup-top-inset-provider';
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
 * Whether the menu would come down as rows go, and the field with it: one that opened upward, and a
 * submenu that did not fit below its row, which ends at that row or at `floor`, the lowest place a menu
 * reaches.
 */
function standsOnItsFoot(list: HTMLElement, floor: number): boolean {
	const menu = list.closest<HTMLElement>('[role="menu"]');
	if (menu === null) return false;
	const { align, side } = menu.dataset;
	if (side === 'bottom') return false;
	return side === 'top' || align === 'end' || menu.getBoundingClientRect().bottom >= floor;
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
	/** The height a menu that stands on its foot keeps while something is typed, else 0. */
	const [keptHeight, setKeptHeight] = useState(0);
	const padding = usePopupCollisionPadding();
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
					const list = results.current;
					if (target.value === '') setKeptHeight(0);
					else if (query === '' && list !== null) {
						const floor =
							window.innerHeight - (typeof padding === 'number' ? padding : padding.bottom);
						// Places are rounded to whole pixels.
						setKeptHeight(standsOnItsFoot(list, floor - 1) ? list.offsetHeight : 0);
					}
					onQueryChange(target.value);
				}}
				onKeyDown={onFieldKeyDown}
			/>
			<div
				ref={results}
				className={styles['results']}
				style={
					{
						'--ob-comp-menu-search-list-height': `${String(keptHeight)}px`,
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
