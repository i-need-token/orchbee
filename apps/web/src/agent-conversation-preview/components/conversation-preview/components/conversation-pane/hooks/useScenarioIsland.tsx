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
 * until the person hides a place that does not leave by itself; null for nothing. A screen the Agent
 * waits at shows first as the line that says so, its rows only once the person asks to answer it
 * here; the page has no terminal to switch to.
 */
export function useScenarioIsland(state: PreviewScenarioState): ConversationIsland | null {
	const intl = useOrchbeeIntl();
	// The start of the scenario whose place the person hid, and of the one whose screen they opened.
	const [hidden, setHidden] = useState<number | null>(null);
	const [answering, setAnswering] = useState<number | null>(null);
	const shown = state.kind === 'shown' ? state : null;
	const island = shown?.feed.island ?? null;
	const source = shown?.feed.current().conversation.source ?? null;
	const serial = shown?.serial ?? null;
	return useMemo((): ConversationIsland | null => {
		if (island === null || source === null || serial === null || hidden === serial) return null;
		const agent = agentName(intl, source);
		const collapseLabel = intl.formatMessage(workbenchMessages.panelConversationIslandCollapse);
		if (island.kind === 'waiting' && answering !== serial) {
			return {
				collapseLabel,
				kind: 'waiting',
				onCollapse: null,
				screen: null,
				title: intl.formatMessage(workbenchMessages.panelConversationWaitingCard, { agent }),
				ways: [
					{
						label: intl.formatMessage(workbenchMessages.panelConversationAnswerHere),
						run: () => setAnswering(serial),
					},
				],
			};
		}
		return {
			collapseLabel,
			kind: island.kind,
			onCollapse: island.kind === 'waiting' ? () => setAnswering(null) : () => setHidden(serial),
			screen: () => <IslandRows rows={island.rows} />,
			title: intl.formatMessage(island.title, { agent }),
			ways: NO_WAYS,
		};
	}, [answering, hidden, intl, island, serial, source]);
}
