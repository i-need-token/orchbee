import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useRef, useState } from 'react';

import type { PendingRequest } from '../../../../../../../../agent-conversation-model';
import { requestTitle } from '../utils/request-title';

/**
 * What a screen reader announces as requests arrive: the newest request's title, whether the Agent
 * waits for it or asked it on the way. Requests already asked when the dock first shows are not news.
 */
export function useArrivalAnnouncement(pending: readonly PendingRequest[]): string {
	const intl = useOrchbeeIntl();
	const known = useRef<ReadonlySet<string> | null>(null);
	const [announcement, setAnnouncement] = useState('');
	useEffect(() => {
		const before = known.current;
		known.current = new Set(pending.map(({ id }) => id));
		if (before === null) return;
		const arrived = pending.filter(({ id }) => !before.has(id)).at(-1);
		if (arrived === undefined) return;
		const title = requestTitle(intl, arrived);
		setAnnouncement(
			intl.formatMessage(
				arrived.blocking
					? agentConversationRequestsMessages.announce
					: agentConversationRequestsMessages.announceAsked,
				{ title },
			),
		);
	}, [intl, pending]);
	return announcement;
}
