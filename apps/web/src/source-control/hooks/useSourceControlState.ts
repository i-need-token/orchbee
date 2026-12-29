import * as React from 'react';

import type { SourceControlModel, SourceControlState } from '../model/SourceControlModel';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * What Source Control's model says, which follows its session while the view that calls this is
 * mounted; null without a model.
 */
export function useSourceControlState(model: SourceControlModel | null): SourceControlState | null {
	React.useLayoutEffect(() => model?.wake(), [model]);
	return React.useSyncExternalStore(
		model?.subscribe ?? subscribeToNothing,
		() => model?.state ?? null,
	);
}
