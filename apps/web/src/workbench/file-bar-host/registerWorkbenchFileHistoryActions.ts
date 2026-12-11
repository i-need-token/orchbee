import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionDisposable,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';

import type { FileOverlayEvent, FileOverlayStore } from '../../file-overlay';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';

type FileHistory = FileOverlayStore['history'];
type FileHistoryPlace = NonNullable<ReturnType<FileHistory['go']>>;

interface RegisterWorkbenchFileHistoryActionsOptions {
	/** Applies an event to the overlay and runs the effects it returns. */
	readonly dispatch: (event: FileOverlayEvent) => void;
	/** Called as a file opens, which closes a File Bar open over the terminal area. */
	readonly fileOpened: () => boolean;
	/** Whether the active tab takes the keys once the overlay shows it. */
	readonly focusOverlay: (focus: boolean) => void;
	readonly scope: ActionScope;
	/** The shown Workspace's overlay. */
	readonly store: FileOverlayStore;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	readonly workspaceId: string;
}

interface FileHistoryAction {
	/** Whether there is a place to show. */
	readonly can: (history: FileHistory) => boolean;
	/** Goes to the place to show; null for none. */
	readonly go: (history: FileHistory) => FileHistoryPlace | null;
	readonly id:
		| typeof WORKBENCH_ACTION_IDS.goBackInFileOverlay
		| typeof WORKBENCH_ACTION_IDS.goForwardInFileOverlay
		| typeof WORKBENCH_ACTION_IDS.goToLastEditInFileOverlay;
	readonly title: ActionMessageDescriptor;
}

const FILE_HISTORY_ACTIONS: readonly FileHistoryAction[] = [
	{
		can: (history) => history.canGo('back'),
		go: (history) => history.go('back'),
		// VS Code parity: workbench.action.navigateBack.
		id: WORKBENCH_ACTION_IDS.goBackInFileOverlay,
		title: fileOverlayMessages.goBack,
	},
	{
		can: (history) => history.canGo('forward'),
		go: (history) => history.go('forward'),
		// VS Code parity: workbench.action.navigateForward.
		id: WORKBENCH_ACTION_IDS.goForwardInFileOverlay,
		title: fileOverlayMessages.goForward,
	},
	{
		can: (history) => history.lastEdit() !== null,
		go: (history) => history.lastEdit(),
		// VS Code parity: workbench.action.navigateToLastEditLocation.
		id: WORKBENCH_ACTION_IDS.goToLastEditInFileOverlay,
		title: fileOverlayMessages.goToLastEdit,
	},
];

const VIEW_CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };

const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
/** The place is gone, or the overlay that showed it is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * The Actions that show a place the person was at in the shown Workspace's overlay, with its
 * selection, and give its editor the keys. Each is offered only while there is such a place. A closed
 * file opens as a preview, as VS Code's Go Back opens it.
 */
export function registerWorkbenchFileHistoryActions({
	dispatch,
	fileOpened,
	focusOverlay,
	scope,
	store,
	typedRuntime,
	workspaceId,
}: RegisterWorkbenchFileHistoryActionsOptions): readonly ActionDisposable[] {
	const { history, openings, state } = store;
	const show = ({
		id,
		input,
		machine,
		selection,
		terminal,
	}: FileHistoryPlace): ActionResult<void> => {
		// A selection was one of the file's text, whatever its tab shows by now.
		if (selection !== null) {
			openings.note(input, machine, { editor: 'text-editor', keepView: true, selection });
		}
		const isOpen = state.getState().tabs.tabs.some((tab) => tab.id === id);
		// A tab that closed opens again where it read its files.
		dispatch(
			isOpen
				? { id, type: 'tab-activated' }
				: { input, machine, preview: true, terminal, type: 'file-opened' },
		);
		fileOpened();
		focusOverlay(true);
		return { kind: 'completed' };
	};
	return FILE_HISTORY_ACTIONS.map(({ can, go, id, title }) =>
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => `${workspaceId}:selection`,
					mode: 'foreground',
				},
				getAvailability: () => (can(history) ? ENABLED : HIDDEN),
				handler: {
					execute: (context) => {
						const place = go(history);
						if (place === null) return SCOPE_CHANGED;
						context.markCommitted();
						return show(place);
					},
				},
				id,
				input: noActionInput,
				title,
			}),
		),
	);
}
