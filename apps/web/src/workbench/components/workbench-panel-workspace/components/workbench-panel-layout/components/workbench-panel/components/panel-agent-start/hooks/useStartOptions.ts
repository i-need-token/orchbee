import {
	WorkbenchDirectoryPathSchema,
	type WorkbenchAgentDraft,
	type WorkbenchAgentLookupOutcome,
} from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type { WorkbenchAgentLookups } from '../../../../../../../../../types/workbench-agent-conversations';

/** The models and modes an Agent lists for a start of it. */
type StartOptions = Extract<
	WorkbenchAgentLookupOutcome,
	{ readonly kind: 'start-options' }
>['options'];

/** What the page knows of its Agent's start options: read, or not yet or not at all. */
export type StartOptionsRead =
	| { readonly kind: 'read'; readonly options: StartOptions }
	| { readonly kind: 'unread' };

const UNREAD: StartOptionsRead = { kind: 'unread' };

/**
 * The models and modes the draft's Agent lists for a start in `folder` on its machine, as the Session
 * reads them, asked again once the Agent or the folder changes; unread until the answer comes, and
 * where none does.
 */
export function useStartOptions(
	lookups: WorkbenchAgentLookups | undefined,
	draft: WorkbenchAgentDraft | null,
	folder: string | null,
): StartOptionsRead {
	const providerId = draft?.providerId ?? null;
	const machine = draft?.machine ?? null;
	const key = `${providerId ?? ''}\n${machine ?? ''}\n${folder ?? ''}`;
	const [answer, setAnswer] = React.useState<{
		readonly key: string;
		readonly read: StartOptionsRead;
	} | null>(null);
	React.useEffect(() => {
		if (lookups?.serves['start-options'] !== true || providerId === null || machine === null) {
			return undefined;
		}
		const directory = WorkbenchDirectoryPathSchema.safeParse(folder);
		if (!directory.success) return undefined;
		let current = true;
		lookups.lookup({ folder: directory.data, kind: 'start-options', machine, providerId }).then(
			(outcome) => {
				if (!current) return;
				setAnswer({
					key,
					read:
						outcome?.kind === 'start-options' ? { kind: 'read', options: outcome.options } : UNREAD,
				});
			},
			() => {
				if (current) setAnswer({ key, read: UNREAD });
			},
		);
		return () => {
			current = false;
		};
	}, [folder, key, lookups, machine, providerId]);
	return answer?.key === key ? answer.read : UNREAD;
}
