import { useWorkbenchFileBarHost } from './useWorkbenchFileBarHost';
import type { WorkbenchFileBarHost } from './workbench-file-bar-host-contract';
import {
	WORKBENCH_SCOPED_SHORTCUT_ENTRIES,
	defaultWorkbenchScopedShortcutBindings,
} from './workbench-scoped-shortcuts';

/** The root of the File Bar host's chunk: nothing outside it reaches this subsystem's code. */
export const workbenchFileBarHost: WorkbenchFileBarHost = {
	defaultScopedShortcutBindings: defaultWorkbenchScopedShortcutBindings,
	scopedShortcuts: WORKBENCH_SCOPED_SHORTCUT_ENTRIES,
	useView: useWorkbenchFileBarHost,
};
