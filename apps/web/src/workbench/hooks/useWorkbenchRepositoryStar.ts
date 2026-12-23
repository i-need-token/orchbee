import { createTypedActionRuntime, type ActionRuntime, type ActionScope } from '@orchbee/actions';
import * as React from 'react';

import { registerWorkbenchRepositoryStarAction } from '../actions/registerWorkbenchRepositoryStarAction';
import type { WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import type { WorkbenchStarHintModel } from '../model/WorkbenchStarHintModel';

interface UseWorkbenchRepositoryStarOptions {
	/** The hint that offers the same page, which whoever opened it needs no more. */
	readonly hint: WorkbenchStarHintModel | undefined;
	/** Absent where no external browser port is wired, so no surface offers the Action. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** The host's scope when the host's own surfaces, such as Settings' About, run it too. */
	readonly registrationScope: ActionScope;
	readonly runtime: ActionRuntime;
}

/** Registers Star on GitHub while a browser can open its page. */
export function useWorkbenchRepositoryStar({
	hint,
	openExternal,
	registrationScope,
	runtime,
}: UseWorkbenchRepositoryStarOptions): void {
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(runtime),
		[runtime],
	);
	React.useEffect(() => {
		if (openExternal === undefined) return undefined;
		const registration = registerWorkbenchRepositoryStarAction({
			openExternal: (target) => {
				openExternal(target);
				hint?.follow();
			},
			scope: registrationScope,
			typedRuntime,
		});
		return () => registration.dispose();
	}, [hint, openExternal, registrationScope, typedRuntime]);
}
