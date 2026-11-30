import type {
	ActionInvocationSource,
	ActionExecution,
	ActionRuntime,
	ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileWorkspaceSession } from '../../file-session';
import { registerTimelineActions } from '../actions/registerTimelineActions';
import type { LocalHistoryCommands } from '../local-history/LocalHistoryCommands';
import type { TimelineModel } from '../model/TimelineModel';
import type { TimelineCommand } from '../types/timeline';

/** Runs an Action a person invoked from the section and says its refusal or failure. */
export type TimelineReportActionOutcome = (
	source: ActionInvocationSource,
	start: () => ActionExecution<unknown>,
) => void;

interface TimelineCommandsOptions {
	readonly localHistory: LocalHistoryCommands;
	readonly model: TimelineModel | null;
	readonly report: TimelineReportActionOutcome;
	readonly runtime: ActionRuntime;
	/** The section's own scope, which its Actions register in. */
	readonly scope: ActionScope;
	readonly session: FileWorkspaceSession | null;
	readonly toggleSource: (source: string) => void;
}

/** A command as a menu or a button offers it now. */
interface OfferedTimelineCommand {
	readonly checked: boolean;
	readonly disabled: boolean;
}

export interface TimelineCommands {
	/** How a command is offered from a surface; null where it is not. */
	readonly offered: (
		command: Pick<TimelineCommand, 'actionId' | 'input'>,
		source: ActionInvocationSource,
	) => OfferedTimelineCommand | null;
	readonly run: (
		command: Pick<TimelineCommand, 'actionId' | 'input'>,
		source: ActionInvocationSource,
	) => void;
}

/**
 * Registers the section's Actions while it shows a Workspace, and returns how its menus and buttons
 * offer and run commands: its own, and those of the overlay and the window that its sources name.
 */
export function useTimelineCommands({
	localHistory,
	model,
	report,
	runtime,
	scope,
	session,
	toggleSource,
}: TimelineCommandsOptions): TimelineCommands {
	React.useEffect(() => {
		if (model === null || session === null) return undefined;
		const registration = registerTimelineActions(runtime, scope, {
			localHistory,
			model,
			session,
			toggleSource,
		});
		return () => registration.dispose();
	}, [localHistory, model, runtime, scope, session, toggleSource]);
	const offered: TimelineCommands['offered'] = useMemoizedFn(({ actionId, input }, source) => {
		const resolved = runtime.resolveAction(actionId, input, { scope, source });
		if (resolved === null || resolved.availability.kind === 'hidden') return null;
		const { availability } = resolved;
		return { checked: availability.checked === true, disabled: availability.kind === 'disabled' };
	});
	const run: TimelineCommands['run'] = useMemoizedFn(({ actionId, input }, source) =>
		report(source, () => runtime.execute(actionId, input, { scope, source })),
	);
	return React.useMemo(() => ({ offered, run }), [offered, run]);
}
