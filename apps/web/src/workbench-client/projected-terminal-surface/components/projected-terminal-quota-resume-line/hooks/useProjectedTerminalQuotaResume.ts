import { createTypedActionRuntime } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { projectedTerminalMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type { WorkbenchTerminalSurfaceProps } from '../../../../../workbench';
import {
	PROJECTED_TERMINAL_ACTION_IDS,
	registerProjectedTerminalQuotaResumeActions,
	type ProjectedTerminalActionCatalog,
	type ProjectedTerminalQuotaResumeRequest,
} from '../../../../projected-terminal-actions';
import {
	ProjectedTerminalSurfaceCapabilityContext,
	type ProjectedTerminalQuotaResume,
} from '../../../contexts/projected-terminal-surface-capability';

const subscribeToNothing = (): (() => void) => () => undefined;

/** What a person can have otherwise now. */
function requestFor({ state }: ProjectedTerminalQuotaResume): ProjectedTerminalQuotaResumeRequest {
	return state === 'waiting' || state === 'held' ? 'decline' : 'resume';
}

interface ProjectedTerminalQuotaResumeView {
	/** What the line's button asks for. */
	readonly request: ProjectedTerminalQuotaResumeRequest;
	readonly resume: ProjectedTerminalQuotaResume;
	ask(): void;
	hide(): void;
}

/**
 * What becomes of the Agent that stopped at its usage limit in this terminal, null while none did,
 * and the two Actions that change it.
 */
export function useProjectedTerminalQuotaResume(
	{
		actionRuntime,
		actionScope,
		notifications,
	}: Pick<WorkbenchTerminalSurfaceProps, 'actionRuntime' | 'actionScope' | 'notifications'>,
	presentationId: TerminalPresentationId,
): ProjectedTerminalQuotaResumeView | null {
	const intl = useOrchbeeIntl();
	const source = React.useContext(ProjectedTerminalSurfaceCapabilityContext)?.quotaResumes;
	const getSnapshot = (): ProjectedTerminalQuotaResume | null =>
		source?.getSnapshot(presentationId) ?? null;
	const resume = React.useSyncExternalStore(
		source?.subscribe ?? subscribeToNothing,
		getSnapshot,
		getSnapshot,
	);
	// One typed runtime registers and executes: the runtime refuses an Action another one registered.
	const actions = React.useMemo(
		() => createTypedActionRuntime<ProjectedTerminalActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	React.useEffect(() => {
		if (source === undefined) return undefined;
		const registrations = registerProjectedTerminalQuotaResumeActions(actions, actionScope, {
			choose: (request) => source.choose(presentationId, request),
			get request() {
				const now = source.getSnapshot(presentationId);
				return now === null ? null : requestFor(now);
			},
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionScope, actions, presentationId, source]);
	const ask = useMemoizedFn((request: ProjectedTerminalQuotaResumeRequest): void => {
		const execution = actions.execute(
			request === 'resume'
				? PROJECTED_TERMINAL_ACTION_IDS.quotaResumeRequest
				: PROJECTED_TERMINAL_ACTION_IDS.quotaResumeDecline,
			undefined,
			{ scope: actionScope, source: 'button' },
		);
		void execution.completion.then((result) => {
			if (result.kind !== 'failed') return;
			void notifications?.notify({
				message: intl.formatMessage(projectedTerminalMessages.quotaResumeNotChanged),
				severity: 'warning',
			});
		});
	});

	if (source === undefined || resume === null) return null;
	const request = requestFor(resume);
	return {
		ask: () => ask(request),
		// A line that stays says enough where this was not taken.
		hide: () => void source.choose(presentationId, 'hide'),
		request,
		resume,
	};
}
