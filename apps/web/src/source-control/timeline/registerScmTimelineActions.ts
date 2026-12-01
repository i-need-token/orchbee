import {
	createTypedActionRuntime,
	defineAction,
	type ActionDisposable,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type ActionSignature,
} from '@orchbee/actions';
import { sourceControlMessages } from '@orchbee/i18n';
import { z } from 'zod';

import type { FileWorkspaceSession } from '../../file-session';
import { SCM_GIT_CATEGORY } from '../actions/scm-action-categories';
import { scmActionInput } from '../actions/scmActionInput';
import type { ScmTimelineVersion } from './scm-timeline-version';
import { SCM_TIMELINE_ACTION_IDS } from './scm-timeline-action-ids';

interface ScmTimelineActionCatalog {
	readonly [SCM_TIMELINE_ACTION_IDS.selectForCompare]: ActionSignature<ScmTimelineVersion>;
}

interface ScmTimelineActionsOptions {
	/** The versions chosen with Select for Compare, by the session they are of. */
	readonly selections: WeakMap<FileWorkspaceSession, ScmTimelineVersion>;
	readonly session: FileWorkspaceSession;
}

const TEXT = z.string().min(1);

const VERSION_INPUT = scmActionInput<ScmTimelineVersion>(
	'ScmTimelineVersion',
	'expected-source-control-version-input',
	z.object({
		key: TEXT,
		name: TEXT,
		path: TEXT,
		pathKey: TEXT,
		ref: TEXT,
		repository: TEXT,
	}),
);

/** Registers what VS Code's Git offers on a file's versions in its timeline besides opening them. */
export function registerScmTimelineActions(
	runtime: ActionRuntime,
	scope: ActionScope,
	{ selections, session }: ScmTimelineActionsOptions,
): ActionDisposable {
	// VS Code parity: git.timeline.selectForCompare.
	return createTypedActionRuntime<ScmTimelineActionCatalog>(runtime).register(
		scope,
		defineAction({
			category: SCM_GIT_CATEGORY,
			execution: {
				concurrency: 'parallel',
				concurrencyKey: () => 'source-control-timeline',
				mode: 'foreground',
			},
			getAvailability: () => ({ kind: 'enabled' }),
			// VS Code keeps it out of its command palette, whose commands name no commit.
			getDiscoveryAvailability: () => ({ kind: 'hidden' }),
			handler: {
				execute: (context, version): ActionResult<void> => {
					context.markCommitted();
					selections.set(session, version);
					return { kind: 'completed' };
				},
			},
			id: SCM_TIMELINE_ACTION_IDS.selectForCompare,
			input: VERSION_INPUT,
			title: sourceControlMessages.timelineSelectForCompare,
		}),
	);
}
