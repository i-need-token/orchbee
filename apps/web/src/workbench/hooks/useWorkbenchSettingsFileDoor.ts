import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchSettingsFilePlace,
} from '../actions/workbench-action-ids';

const NOTHING_FOLLOWED = (): void => undefined;

/**
 * Runs Open Settings File from Settings, which sits beside the Workbench; undefined while the window
 * offers no such Action, as without a File Bar or while nothing it shows reaches this computer's
 * files. `followed` says whether anything shows the door, so that a closed Settings follows nothing.
 * It runs through the runtime itself, since a typed runtime runs only the Actions it registered.
 */
export function useWorkbenchSettingsFileDoor(
	runtime: ActionRuntime,
	scope: ActionScope,
	followed: boolean,
): ((place?: WorkbenchSettingsFilePlace) => void) | undefined {
	const invocation = React.useMemo(() => ({ scope, source: 'button' }) as const, [scope]);
	const subscribe = React.useMemo(
		() =>
			(listener: () => void): (() => void) => {
				if (!followed) return NOTHING_FOLLOWED;
				const subscription = runtime.subscribe(listener);
				return () => subscription.dispose();
			},
		[followed, runtime],
	);
	const offered = (): boolean =>
		followed &&
		runtime.resolveAction(WORKBENCH_ACTION_IDS.openSettingsFile, undefined, invocation)
			?.availability.kind === 'enabled';
	const shown = React.useSyncExternalStore(subscribe, offered, offered);
	const open = useMemoizedFn((place?: WorkbenchSettingsFilePlace): void => {
		runtime.execute(WORKBENCH_ACTION_IDS.openSettingsFile, place, invocation);
	});
	return shown ? open : undefined;
}
