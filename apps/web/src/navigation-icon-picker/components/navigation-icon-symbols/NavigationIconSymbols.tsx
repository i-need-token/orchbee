import { Input } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import {
	NAVIGATION_ICON_SYMBOL_IDS,
	navigationIconSymbolId,
	type NavigationIconSymbolId,
} from '../../../navigation-icon';
import { NavigationIconOptions } from '../navigation-icon-options/NavigationIconOptions';
import styles from './NavigationIconSymbols.module.css';

interface NavigationIconSymbolsProps {
	readonly chosen: NavigationIconSymbolId | null;
	/** The color the chosen symbol shows. */
	readonly color: string;
	/** Names the symbols as a group. */
	readonly label: string;
	readonly nameOf: (symbol: NavigationIconSymbolId) => string;
	/** Stands in place of the symbols while none matches. */
	readonly noneLabel: string;
	/** Names the search field, and stands in it while it is empty. */
	readonly searchLabel: string;
	readonly onChoose: (symbol: NavigationIconSymbolId) => void;
}

/**
 * The symbols a person can choose and a field that searches them by name, in the person's language
 * or by the symbol's own English name. The symbols stand by subject, eight to a row.
 */
export function NavigationIconSymbols({
	chosen,
	color,
	label,
	nameOf,
	noneLabel,
	searchLabel,
	onChoose,
}: NavigationIconSymbolsProps): ReactNode {
	const [search, setSearch] = useState('');
	const sought = search.trim().toLocaleLowerCase();
	const options = NAVIGATION_ICON_SYMBOL_IDS.map((symbol) => ({
		id: symbol,
		name: nameOf(symbol),
		view: { color, kind: 'symbol' as const, symbol },
	})).filter(
		(option) =>
			sought === '' ||
			option.name.toLocaleLowerCase().includes(sought) ||
			option.id.includes(sought),
	);
	return (
		<div className={styles['root']}>
			<Input
				aria-label={searchLabel}
				autoCapitalize='off'
				autoComplete='off'
				className={styles['search']}
				placeholder={searchLabel}
				size='xs'
				spellCheck={false}
				value={search}
				onChange={(event) => setSearch(event.currentTarget.value)}
			/>
			{options.length === 0 ? (
				<p className={styles['none']}>{noneLabel}</p>
			) : (
				<NavigationIconOptions
					chosen={chosen}
					label={label}
					look='plain'
					options={options}
					onChoose={(id) => {
						const symbol = navigationIconSymbolId(id);
						if (symbol !== null) onChoose(symbol);
					}}
				/>
			)}
		</div>
	);
}
