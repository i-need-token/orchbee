import { createTypedActionRuntime, type ActionRuntime, type ActionScope } from '@orchbee/actions';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileWorkspaceSession } from '../../file-session';
import type { TimelineSource } from '../../file-timeline';
import {
	registerScmCommitActions,
	type ScmCommitActionCatalog,
} from '../actions/registerScmCommitActions';
import { scmWorkspaceOf } from '../model/scmWorkspaceOf';
import { registerScmTimelineActions } from '../timeline/registerScmTimelineActions';
import type { ScmTimelineVersion } from '../timeline/scm-timeline-version';
import { ScmTimelineSource } from '../timeline/ScmTimelineSource';

interface ScmTimelineOptions {
	readonly actionRuntime: ActionRuntime;
	/** The scope the timeline's own Actions nest in. */
	readonly actionScope: ActionScope;
	/** Opens a page in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	readonly session: FileWorkspaceSession | null;
}

interface ScmTimeline {
	/** Whether the Workspace shows a repository now. */
	readonly hasRepositories: boolean;
	/** The scope that holds what the timeline's items run, which the timeline nests in. */
	readonly scope: ActionScope;
	/** The session's timeline of commits; none without one. */
	readonly sources: readonly TimelineSource[];
}

const NO_SOURCES: readonly TimelineSource[] = [];

/** What Git gives the timeline of a session: the source of commits, and the Actions on them. */
export function useScmTimeline({
	actionRuntime,
	actionScope,
	openExternal,
	session,
}: ScmTimelineOptions): ScmTimeline {
	const intl = useOrchbeeIntl();
	const [selections] = React.useState(
		() => new WeakMap<FileWorkspaceSession, ScmTimelineVersion>(),
	);
	const scope = React.useMemo(
		() => actionRuntime.createScope('source-control-timeline', actionScope),
		[actionRuntime, actionScope],
	);
	const commits = React.useMemo(
		() => createTypedActionRuntime<ScmCommitActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	React.useEffect(() => {
		const registered = registerScmCommitActions(commits, scope, { openExternal });
		return () => registered.dispose();
	}, [commits, openExternal, scope]);
	React.useEffect(() => {
		if (session === null) return undefined;
		const registered = registerScmTimelineActions(actionRuntime, scope, { selections, session });
		return () => registered.dispose();
	}, [actionRuntime, scope, selections, session]);
	const opensPages = openExternal !== undefined;
	const sources = React.useMemo(
		() =>
			session === null
				? NO_SOURCES
				: [new ScmTimelineSource({ intl, opensPages, selections, session })],
		[intl, opensPages, selections, session],
	);
	const workspace = session === null ? null : scmWorkspaceOf(session.git);
	const subscribe = React.useMemo(
		() => (listener: () => void) =>
			workspace === null ? () => undefined : workspace.observe(listener, { status: false }),
		[workspace],
	);
	const hasRepositories = React.useSyncExternalStore(
		subscribe,
		() => workspace !== null && workspace.state.repositories.length > 0,
	);
	return { hasRepositories, scope, sources };
}
