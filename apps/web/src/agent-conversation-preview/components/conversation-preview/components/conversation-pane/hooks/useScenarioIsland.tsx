import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { useMemo, useState } from 'react';

import type { ConversationIsland } from '../../../../../../agent-conversation-island';
import { agentName } from '../../../../../../agent-conversation-view';
import type { PreviewScenarioState } from '../../../../../PreviewScenarios';
import { ScenarioScreen } from '../components/scenario-screen/ScenarioScreen';

/**
 * What the shown scenario's Agent draws itself, as the conversation shows it in its place for it,
 * until the person hides a place that does not leave by itself; null for nothing.
 */
export function useScenarioIsland(state: PreviewScenarioState): ConversationIsland | null {
	const intl = useOrchbeeIntl();
	// The start of the scenario whose place the person hid.
	const [hidden, setHidden] = useState<number | null>(null);
	const shown = state.kind === 'shown' ? state : null;
	const island = shown?.feed.island ?? null;
	const source = shown?.feed.current().conversation.source ?? null;
	const serial = shown?.serial ?? null;
	return useMemo((): ConversationIsland | null => {
		if (island === null || source === null || serial === null || hidden === serial) return null;
		const agent = agentName(intl, source);
		return {
			collapseLabel: intl.formatMessage(workbenchMessages.panelConversationIslandCollapse),
			hint: island.hint === null ? null : intl.formatMessage(island.hint, { agent }),
			kind: island.kind,
			onCollapse: island.kind === 'waiting' ? null : () => setHidden(serial),
			screen: () => <ScenarioScreen rows={island.rows} />,
			title: intl.formatMessage(island.title, { agent }),
		};
	}, [hidden, intl, island, serial, source]);
}
