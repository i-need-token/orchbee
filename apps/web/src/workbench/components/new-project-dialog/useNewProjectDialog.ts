import {
	defineAction,
	noActionInput,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
} from '../../actions/workbench-action-ids';

interface UseNewProjectDialogOptions {
	readonly scope: ActionScope;
	/** The Workbench's own, as its menus and Search start New Project through it. */
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

export interface NewProjectDialogView {
	readonly close: () => void;
	readonly open: boolean;
}

/** Whether the question for a new Project's name is open, which the New Project Action asks. */
export function useNewProjectDialog({
	scope,
	typedRuntime,
}: UseNewProjectDialogOptions): NewProjectDialogView {
	const [open, setOpen] = React.useState(false);
	React.useEffect(() => {
		const registration = typedRuntime.register(
			scope,
			defineAction({
				category: { id: 'projects', title: workbenchMessages.actionCategoryProjects },
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'project-new',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: open ? 'disabled' : 'enabled' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						setOpen(true);
						return { kind: 'completed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.newProject,
				input: noActionInput,
				title: workbenchMessages.projectNew,
			}),
		);
		return () => registration.dispose();
	}, [open, scope, typedRuntime]);
	return { close: useMemoizedFn(() => setOpen(false)), open };
}
