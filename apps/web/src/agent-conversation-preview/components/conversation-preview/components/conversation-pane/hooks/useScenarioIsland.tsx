import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { useMemo, useState } from 'react';

import {
	IslandRows,
	type ConversationIsland,
	type ConversationIslandWay,
} from '../../../../../../agent-conversation-island';
import { agentName } from '../../../../../../agent-conversation-view';
import type { PreviewScenarioState } from '../../../../../PreviewScenarios';

const NO_WAYS: readonly ConversationIslandWay[] = [];

/**
 * What the shown scenario's Agent draws itself, as the conversation shows it in its place for it,
 * until the person hides a place that does not leave by itself; null for nothing. One with a line
 * that says so shows that line first, its rows only once the person asks for them, and that line
 * again once they put them away; the page has no terminal to switch to.
 */
export function useScenarioIsland(state: PreviewScenarioState): ConversationIsland | null {
	const intl = useOrchbeeIntl();
	// The start of the scenario whose place the person hid, and of the one whose rows they opened.
	const [hidden, setHidden] = useState<number | null>(null);
	const [opened, setOpened] = useState<number | null>(null);
	const shown = state.kind === 'shown' ? state : null;
	const island = shown?.feed.island ?? null;
	const source = shown?.feed.current().conversation.source ?? null;
	const serial = shown?.serial ?? null;
	return useMemo((): ConversationIsland | null => {
		if (island === null || source === null || serial === null || hidden === serial) return null;
		const agent = agentName(intl, source);
		const collapseLabel = intl.formatMessage(workbenchMessages.panelConversationIslandCollapse);
		const { card } = island;
		if (card !== undefined && opened !== serial) {
			return {
				collapseLabel,
				kind: island.kind,
				onCollapse: null,
				screen: null,
				title: intl.formatMessage(card.title, { agent }),
				ways: [{ label: intl.formatMessage(card.way), run: () => setOpened(serial) }],
			};
		}
		return {
			collapseLabel,
			kind: island.kind,
			onCollapse: card === undefined ? () => setHidden(serial) : () => setOpened(null),
			screen: () => <IslandRows rows={island.rows} />,
			title: intl.formatMessage(island.title, { agent }),
			ways: NO_WAYS,
		};
	}, [hidden, intl, island, opened, serial, source]);
}
