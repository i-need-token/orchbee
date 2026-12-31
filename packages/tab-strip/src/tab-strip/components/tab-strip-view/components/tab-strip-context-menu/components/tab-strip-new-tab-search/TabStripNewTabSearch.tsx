import { MenuSearch } from '@orchbee/ui/components';
import { type ReactNode, useState } from 'react';

import { useTabStripMessages } from '../../../../../../hooks/useTabStripMessages';
import type { TabStripMessages } from '../../../../../../types/tab-strip-messages';
import type { TabStripNewTabChoice } from '../../../../../../types/tab-strip-options';
import { TabStripNewTabRows } from '../tab-strip-new-tab-rows/TabStripNewTabRows';

interface TabStripNewTabSearchProps {
	readonly choices: readonly TabStripNewTabChoice[];
	/** The strip's messages, which a host drawing the menu outside the strip passes. */
	readonly messages?: TabStripMessages | undefined;
	readonly onChoose: (choice: TabStripNewTabChoice) => void;
}

/**
 * A submenu's choices under a search field, matched by name: those it opened with, then any that came
 * since, such as an Agent that a lookup found, so that no row moves under the pointer.
 */
export function TabStripNewTabSearch({
	choices,
	messages: hostMessages,
	onChoose,
}: TabStripNewTabSearchProps): ReactNode {
	const stripMessages = useTabStripMessages();
	const messages = hostMessages ?? stripMessages;
	const [opened] = useState(choices);
	const [query, setQuery] = useState('');
	const needle = query.trim().toLocaleLowerCase();
	const later = choices.filter(({ id }) => !opened.some((choice) => choice.id === id));
	const matches = [...opened, ...later].filter((choice) =>
		choice.label.toLocaleLowerCase().includes(needle),
	);
	return (
		<MenuSearch
			emptyLabel={matches.length > 0 ? undefined : messages.newTabMenuNoMatch}
			label={messages.newTabMenuSearch}
			query={query}
			onQueryChange={setQuery}
		>
			<TabStripNewTabRows key={needle} section={{ choices: matches }} onChoose={onChoose} />
		</MenuSearch>
	);
}
