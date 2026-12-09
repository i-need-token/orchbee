import { useMemoizedFn } from '@orchbee/foundation/react';
import { resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import {
	fileNameComparer,
	type FileRecordStorage,
	type FileWorkspaceSession,
} from '../../file-session';
import type { UserSettingsControl } from '../../user-settings';
import { SCM_STATUS_MESSAGES } from '../constants/scm-status-messages';
import type { ScmResourceStatus } from '../model/scm-resource';
import type { ScmClosedRepositories } from '../model/ScmClosedRepositories';
import { ScmCommitInputs } from '../model/ScmCommitInputs';
import {
	SourceControlModel,
	type ScmViewMemory,
	type SourceControlState,
} from '../model/SourceControlModel';

/** Workspaces whose Source Control memory stays while the view shows, least recently shown going. */
const REMEMBERED_WORKSPACES = 50;

function subscribeToNothing(): () => void {
	return () => undefined;
}

interface SourceControlModelOptions {
	/** The repositories closed in each Workspace, which the view leaves out. */
	readonly closed: ScmClosedRepositories;
	/** The active Workspace's file session; null while there is none to show. */
	readonly session: FileWorkspaceSession | null;
	readonly settings: UserSettingsControl | undefined;
	readonly storage: FileRecordStorage | undefined;
}

interface SourceControlModelView {
	/** The model over the session; null without a session and before the first one is built. */
	readonly model: SourceControlModel | null;
	readonly state: SourceControlState | null;
}

/**
 * Source Control over the session it is given. Another session or locale builds another model, and
 * the one it replaces is disposed, ending its subscriptions and reads; what each Workspace's view
 * remembers, its tree's place and the commit inputs, stays for its next one, as the repositories
 * closed there stay in `closed`, which its count of changes reads as well.
 */
export function useSourceControlModel({
	closed,
	session,
	settings,
	storage,
}: SourceControlModelOptions): SourceControlModelView {
	const intl = useOrchbeeIntl();
	const locale = resolveOrchbeeLocale([intl.locale]);
	const [memories] = React.useState(() => new Map<string, ScmViewMemory>());
	const [model, setModel] = React.useState<SourceControlModel | null>(null);
	const statusText = useMemoizedFn((status: ScmResourceStatus) =>
		intl.formatMessage(SCM_STATUS_MESSAGES[status]),
	);
	React.useEffect(() => {
		if (session === null) return undefined;
		const { workspaceId } = session;
		const memory = memories.get(workspaceId) ?? {
			changes: null,
			discovered: [],
			inputs: new ScmCommitInputs(storage, workspaceId),
		};
		memories.delete(workspaceId);
		memories.set(workspaceId, memory);
		for (const [remembered, { inputs }] of memories) {
			if (memories.size <= REMEMBERED_WORKSPACES) break;
			memories.delete(remembered);
			inputs.release();
		}
		const built = new SourceControlModel({
			closed,
			compareNames: fileNameComparer(locale),
			memory,
			session,
			settings,
			statusText,
			storage,
		});
		setModel(built);
		// What the inputs hold outlasts the window only once it is kept.
		const save = (): void => memory.inputs.save();
		window.addEventListener('pagehide', save);
		return () => {
			window.removeEventListener('pagehide', save);
			save();
			setModel(null);
			built.dispose();
		};
	}, [closed, locale, memories, session, settings, statusText, storage]);
	React.useEffect(
		() => () => {
			for (const { inputs } of memories.values()) inputs.release();
		},
		[memories],
	);
	const state = React.useSyncExternalStore(
		model === null ? subscribeToNothing : model.subscribe,
		() => model?.state ?? null,
	);
	return { model, state };
}
