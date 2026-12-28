import * as React from 'react';

import { CONVERSATION_COMES_MS } from '../../../../../../../model/workbench-conversation-wait';

/**
 * Whether a Panel `waits` for its conversation for so long that it says so. Most are there before,
 * and an empty Panel is calmer than words that come and go.
 */
export function useLongWait(waits: boolean): boolean {
	const [long, setLong] = React.useState(false);
	React.useEffect(() => {
		if (!waits) return undefined;
		const timer = setTimeout(() => setLong(true), CONVERSATION_COMES_MS);
		return () => {
			clearTimeout(timer);
			setLong(false);
		};
	}, [waits]);
	return waits && long;
}
