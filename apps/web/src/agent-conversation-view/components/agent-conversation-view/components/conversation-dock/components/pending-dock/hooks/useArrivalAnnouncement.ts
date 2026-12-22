import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useRef, useState } from 'react';

import type { PendingRequest } from '../../../../../../../../agent-conversation-model';
import { requestTitle } from '../utils/request-title';

/**
 * What a screen reader announces as requests arrive: the newest request's title, whether the Agent,
 * named `agent`, waits for it or asked it on the way, for as long as the request is there. Requests
 * already asked when the dock first shows are not news.
 */
export function useArrivalAnnouncement(pending: readonly PendingRequest[], agent: string): string {
	const intl = useOrchbeeIntl();
	const known = useRef<ReadonlySet<string> | null>(null);
	const [announced, setAnnounced] = useState({ request: '', text: '' });
	useEffect(() => {
		const before = known.current;
		known.current = new Set(pending.map(({ id }) => id));
		if (before === null) return;
		const arrived = pending.filter(({ id }) => !before.has(id)).at(-1);
		if (arrived === undefined) return;
		const title = requestTitle(intl, arrived, agent);
		const { announce, announceAsked } = agentConversationRequestsMessages;
		const text = intl.formatMessage(arrived.blocking ? announce : announceAsked, { agent, title });
		setAnnounced({ request: arrived.id, text });
	}, [agent, intl, pending]);
	return pending.some(({ id }) => id === announced.request) ? announced.text : '';
}
