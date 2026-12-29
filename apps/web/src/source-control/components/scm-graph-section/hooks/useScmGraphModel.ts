import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileError, FileWorkspaceSession } from '../../../../file-session';
import type { ScmGraphModel, ScmGraphState } from '../../../graph/ScmGraphModel';
import type { SourceControlNotifications } from '../../../types/source-control-ports';
import { tellGitFailure } from '../../../utils/tellGitFailure';

interface UseScmGraphModelOptions {
	readonly graph: ScmGraphModel;
	readonly notifications: SourceControlNotifications;
	readonly session: FileWorkspaceSession;
	/** Whether the section shows its rows. */
	readonly shown: boolean;
}

interface ScmGraphView {
	/** The model while the section shows its rows. */
	readonly model: ScmGraphModel | null;
	readonly state: ScmGraphState | null;
}

/**
 * The Graph of Source Control's repositories, which follows them while its section shows its rows
 * and starts as the section last showed it.
 */
export function useScmGraphModel({
	graph,
	notifications,
	session,
	shown,
}: UseScmGraphModelOptions): ScmGraphView {
	const intl = useOrchbeeIntl();
	const onFailed = useMemoizedFn((error: FileError) => {
		tellGitFailure(notifications, intl, session, error);
	});
	React.useLayoutEffect(() => (shown ? graph.wake(onFailed) : undefined), [graph, onFailed, shown]);
	const state = React.useSyncExternalStore(graph.subscribe, () => graph.state);
	return shown ? { model: graph, state } : { model: null, state: null };
}
