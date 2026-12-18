import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	loadAgentConversationLive,
	type AgentConversationLiveModule,
} from '../../../../../../../../../../agent-conversation-live';

/** The conversation's chunk: loading, loaded, or failed to load, which `retry` asks for again. */
type LiveModuleState =
	| { readonly kind: 'loading' }
	| { readonly kind: 'failed' }
	| { readonly kind: 'ready'; readonly module: AgentConversationLiveModule };

const LOADING: LiveModuleState = { kind: 'loading' };
const FAILED: LiveModuleState = { kind: 'failed' };

/** Loads the conversation's chunk for the page, once each time the page or a retry asks. */
export function useLiveModule(): { readonly retry: () => void; readonly state: LiveModuleState } {
	const [attempt, setAttempt] = React.useState(0);
	const [state, setState] = React.useState<LiveModuleState>(LOADING);
	React.useEffect(() => {
		let current = true;
		loadAgentConversationLive().then(
			(module) => {
				if (current) setState({ kind: 'ready', module });
			},
			() => {
				if (current) setState(FAILED);
			},
		);
		return () => {
			current = false;
		};
	}, [attempt]);
	const retry = useMemoizedFn(() => {
		setState(LOADING);
		setAttempt((last) => last + 1);
	});
	return { retry, state };
}
