import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, useState } from 'react';

import type { ConversationActions } from '../../../../../../../agent-conversation-view-ports';

interface StopRequest {
	/** When the person last asked the Agent to stop, in the feed's time, until it answered; null otherwise. */
	readonly since: number | null;
	/** Asks the Agent to stop; false where it cannot be stopped from here. */
	readonly request: () => boolean;
}

/**
 * The person's request that the Agent stop its turn, which holds until the Agent answers it. What the
 * answer brings is the caller's: the Agent stopped, or why it did not.
 */
export function useStopRequest(
	stop: ConversationActions['stop'] | undefined,
	now: () => number,
	answered: (reason: { readonly stopped: boolean; readonly reason: string | null }) => void,
): StopRequest {
	const [since, setSince] = useState<number | null>(null);
	const serial = useRef(0);
	const request = useMemoizedFn((): boolean => {
		if (stop === undefined) return false;
		serial.current += 1;
		const asked = serial.current;
		setSince(now());
		const settle = (stopped: boolean, reason: string | null): void => {
			// A later request answers for itself.
			if (asked !== serial.current) return;
			setSince(null);
			answered({ reason, stopped });
		};
		stop()
			.then((result) =>
				settle(result.kind === 'done', result.kind === 'failed' ? result.reason : null),
			)
			.catch(() => settle(false, null));
		return true;
	});
	return { request, since };
}
