import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { sessionSwitcherMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import {
	isDefaultSession,
	sameSession,
	sessionLabel,
	typedLabel,
} from '../model/workbench-session-rows';
import type {
	WorkbenchSessionChange,
	WorkbenchSessionChangeAnswer,
	WorkbenchSessionMachine,
	WorkbenchSessionRow,
	WorkbenchSessions,
	WorkbenchSessionsSnapshot,
} from '../types/workbench-sessions';

const DEFAULT_SESSION = 'default';
const ENABLED: ActionAvailability = { kind: 'enabled' };
const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const NO_SNAPSHOT = (): WorkbenchSessionsSnapshot | null => null;

/** One Session as the switcher lists it. */
export interface WorkbenchSessionSwitcherRow {
	/** Whether this window shows it. */
	readonly current: boolean;
	/** Never for `default`; only a stopped Session can go, so a running one says why not. */
	readonly deletion: 'allowed' | 'never' | 'stop-first';
	/** What the switcher shows: its display name, else Default for `default`, else its name. */
	readonly label: string;
	/** Its terminals on each remote machine; none while its Server does not say. */
	readonly machines: readonly WorkbenchSessionMachine[];
	readonly name: string;
	readonly state: WorkbenchSessionRow['state'];
	readonly terminals: number | null;
}

/** The dialog over the window, for one Session or for a new one. */
export type WorkbenchSessionDialog =
	| { readonly kind: 'delete' | 'stop'; readonly row: WorkbenchSessionSwitcherRow }
	| { readonly kind: 'new' }
	| {
			readonly kind: 'rename';
			readonly row: WorkbenchSessionSwitcherRow;
			/** The field's text: the display name as typed, blank for none. */
			readonly text: string;
	  };

/** What New Session asks for. A null copy starts from the defaults; a null label sets none. */
export interface WorkbenchSessionDraft {
	readonly copy: string | null;
	readonly label: string | null;
	readonly name: string;
}

/** Why New Session did not create it: the name is taken after all, or anything else. */
export type WorkbenchSessionCreationRefusal = 'failed' | 'taken';

/** A change the switcher could not finish, as the window's status line says it. */
export interface WorkbenchSessionSwitcherNotice {
	readonly descriptor: (typeof sessionSwitcherMessages)[keyof typeof sessionSwitcherMessages];
	readonly values?: Readonly<Record<string, string>> | undefined;
}

export interface WorkbenchSessionSwitcherView {
	readonly progress: string | undefined;
	readonly rowProgress: (name: string) => string | undefined;
	/** The Session the window shows; null while the list does not hold it. */
	readonly current: WorkbenchSessionSwitcherRow | null;
	readonly dialog: WorkbenchSessionDialog | null;
	readonly menuOpen: boolean;
	readonly rows: readonly WorkbenchSessionSwitcherRow[];
	/** The switcher's button, where a dialog returns focus as it closes. */
	readonly triggerReference: React.RefObject<HTMLButtonElement | null>;
	/** Cancel, Escape, the close button and the backdrop. */
	readonly closeDialog: () => void;
	/** Stop or Delete in their confirmation. */
	readonly confirm: () => void;
	/** Creates the Session and, once it exists, shows it in this window. */
	readonly create: (
		draft: WorkbenchSessionDraft,
	) => Promise<WorkbenchSessionCreationRefusal | null>;
	readonly openDialog: (kind: WorkbenchSessionDialog['kind'], name?: string) => void;
	readonly rename: () => void;
	readonly setMenuOpen: (open: boolean) => void;
	readonly setRenameText: (text: string) => void;
	/** Shows the Session `name` in this window, which starts it when it is stopped. */
	readonly switchTo: (name: string) => void;
}

interface UseWorkbenchSessionSwitcherOptions {
	/** Where Switch Session… registers; without both it has no Action. */
	readonly actionRuntime?: ActionRuntime | undefined;
	readonly actionScope?: ActionScope | undefined;
	/** Says a change that did not finish. */
	readonly report: (notice: WorkbenchSessionSwitcherNotice) => void;
	/** Shows the switcher where the layout leaves it out, before Switch Session… opens its menu. */
	readonly reveal?: (() => void) | undefined;
	/** Whether the layout shows the switcher; its menu closes while it does not. */
	readonly shown: boolean;
	/** This computer's Sessions; without them, or before their first reading, there is no switcher. */
	readonly sessions: WorkbenchSessions | undefined;
}

/** A change that answered with no telling whether it took effect. */
function unknown(answer: WorkbenchSessionChangeAnswer): boolean {
	return (
		answer.outcome === 'failed' &&
		(answer.reason === 'timed-out' || answer.reason === 'interrupted')
	);
}

function rowOf(
	row: WorkbenchSessionRow,
	current: string,
	defaultLabel: string,
): WorkbenchSessionSwitcherRow {
	let deletion: WorkbenchSessionSwitcherRow['deletion'] = 'stop-first';
	if (isDefaultSession(row.name)) deletion = 'never';
	else if (row.state === 'stopped') deletion = 'allowed';
	const shown = sameSession(row.name, current);
	return {
		current: shown,
		deletion,
		label: sessionLabel(row, defaultLabel),
		machines: row.machines ?? [],
		name: row.name,
		state: row.state,
		terminals: row.terminals,
	};
}

/**
 * The Session switcher's state, which the window keeps whichever place shows the switcher: its
 * menu, the dialog over the window, and the changes they ask of the Client. A change the window
 * does not wait for says only a failure, since the list then shows what became of it; New Session
 * waits in its dialog, and a creation that finishes after its dialog closed switches nothing.
 */
export function useWorkbenchSessionSwitcher({
	actionRuntime,
	actionScope,
	report,
	reveal,
	sessions,
	shown,
}: UseWorkbenchSessionSwitcherOptions): WorkbenchSessionSwitcherView | null {
	const intl = useOrchbeeIntl();
	const getSnapshot = sessions?.getSnapshot ?? NO_SNAPSHOT;
	const snapshot = React.useSyncExternalStore(
		sessions?.subscribe ?? NO_SUBSCRIPTION,
		getSnapshot,
		getSnapshot,
	);
	const [pending, setPending] = React.useState<readonly WorkbenchSessionChange[]>([]);
	const change = useMemoizedFn(
		async (request: WorkbenchSessionChange): Promise<WorkbenchSessionChangeAnswer> => {
			if (sessions === undefined) return { outcome: 'failed', reason: null };
			setPending((current) => [...current, request]);
			try {
				return await sessions.change(request);
			} catch {
				return { outcome: 'failed', reason: null };
			} finally {
				setPending((current) => current.filter((entry) => entry !== request));
			}
		},
	);
	const progressLabel = (request: WorkbenchSessionChange | undefined): string | undefined => {
		if (request === undefined) return undefined;
		const labels = {
			create: sessionSwitcherMessages.creating,
			delete: sessionSwitcherMessages.deleting,
			rename: sessionSwitcherMessages.renaming,
			stop: sessionSwitcherMessages.stopping,
		};
		return intl.formatMessage(labels[request.kind]);
	};
	const [menuOpen, setMenuOpenState] = React.useState(false);
	// Switch Session… asked for the menu while the layout left the switcher out.
	const [openOnShow, setOpenOnShow] = React.useState(false);
	const [dialog, setDialog] = React.useState<WorkbenchSessionDialog | null>(null);
	const triggerReference = React.useRef<HTMLButtonElement | null>(null);
	// Each New Session dialog's own mark, so a creation finishing after it closed switches nothing.
	const creationDialog = React.useRef<object | null>(null);
	const defaultLabel = intl.formatMessage(sessionSwitcherMessages.defaultLabel);
	const rows = React.useMemo(
		() =>
			snapshot === null
				? []
				: snapshot.sessions.map((row) => rowOf(row, snapshot.current, defaultLabel)),
		[defaultLabel, snapshot],
	);
	const offered = sessions !== undefined && snapshot !== null;
	// The menu opens once its switcher shows, and closes as the layout drops it, so it never opens
	// again by itself wherever the switcher next shows.
	if (offered && shown && openOnShow) {
		setOpenOnShow(false);
		setMenuOpenState(true);
	}
	if (menuOpen && (!offered || !shown)) setMenuOpenState(false);
	const rowNamed = (name: string): WorkbenchSessionSwitcherRow | undefined =>
		rows.find((row) => sameSession(row.name, name));

	const setMenuOpen = useMemoizedFn((open: boolean) => {
		// The list is read every few seconds; an opening menu reads it at once.
		if (open) sessions?.refresh();
		setMenuOpenState(open);
	});
	const switchTo = useMemoizedFn((name: string) => {
		setMenuOpenState(false);
		if (snapshot === null || sameSession(name, snapshot.current)) return;
		sessions?.switchTo(name);
	});
	const openDialog = useMemoizedFn((kind: WorkbenchSessionDialog['kind'], name?: string) => {
		setMenuOpenState(false);
		if (kind === 'new') {
			creationDialog.current = {};
			setDialog({ kind });
			return;
		}
		const row = name === undefined ? undefined : rowNamed(name);
		if (row === undefined) return;
		if (kind === 'rename') {
			const label = snapshot?.sessions.find((session) =>
				sameSession(session.name, row.name),
			)?.label;
			setDialog({ kind, row, text: label ?? '' });
			return;
		}
		setDialog({ kind, row });
	});
	const closeDialog = useMemoizedFn(() => {
		creationDialog.current = null;
		setDialog(null);
	});
	const setRenameText = useMemoizedFn((text: string) => {
		setDialog((current) => (current?.kind === 'rename' ? { ...current, text } : current));
	});
	const create = useMemoizedFn(
		async (draft: WorkbenchSessionDraft): Promise<WorkbenchSessionCreationRefusal | null> => {
			if (sessions === undefined) return 'failed';
			const mark = creationDialog.current;
			const answer = await change({ kind: 'create', ...draft });
			if (answer.outcome === 'done') {
				if (mark === null || creationDialog.current !== mark) return null;
				creationDialog.current = null;
				setDialog(null);
				sessions.switchTo(draft.name);
				return null;
			}
			return answer.outcome === 'refused' && answer.reason === 'exists' ? 'taken' : 'failed';
		},
	);
	const rename = useMemoizedFn(() => {
		if (sessions === undefined || dialog?.kind !== 'rename') return;
		setDialog(null);
		void change({ kind: 'rename', label: typedLabel(dialog.text), name: dialog.row.name }).then(
			(answer) => {
				if (answer.outcome !== 'done') report({ descriptor: sessionSwitcherMessages.renameFailed });
			},
		);
	});
	const confirm = useMemoizedFn(() => {
		if (sessions === undefined || (dialog?.kind !== 'stop' && dialog?.kind !== 'delete')) return;
		const { kind, row } = dialog;
		const values = { session: row.label };
		setDialog(null);
		if (kind === 'stop') {
			void change({ kind: 'stop', name: row.name }).then((answer) => {
				if (answer.outcome === 'done' || answer.outcome === 'cancelled') return;
				report(
					unknown(answer)
						? { descriptor: sessionSwitcherMessages.unknown }
						: { descriptor: sessionSwitcherMessages.stopFailed, values },
				);
			});
			return;
		}
		void change({ kind: 'delete', name: row.name }).then((answer) => {
			if (answer.outcome === 'done') {
				// The window cannot keep showing a Session that no longer exists.
				if (row.current) sessions.switchTo(DEFAULT_SESSION);
				return;
			}
			if (answer.outcome === 'cancelled') return;
			if (unknown(answer)) report({ descriptor: sessionSwitcherMessages.unknown });
			else if (answer.reason === 'in-use')
				report({ descriptor: sessionSwitcherMessages.deleteRunning, values });
			else report({ descriptor: sessionSwitcherMessages.deleteFailed, values });
		});
	});
	const openMenuFromAction = useMemoizedFn(() => {
		if (shown) {
			setMenuOpen(true);
			return;
		}
		sessions?.refresh();
		setOpenOnShow(true);
		reveal?.();
	});

	React.useEffect(() => {
		if (!offered || actionRuntime === undefined || actionScope === undefined) return undefined;
		const registration = actionRuntime.register(
			actionScope,
			defineAction({
				category: { id: 'navigation', title: workbenchMessages.actionCategoryNavigation },
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'session-switch',
					mode: 'foreground',
				},
				getAvailability: () => ENABLED,
				handler: {
					execute: (context) => {
						context.markCommitted();
						openMenuFromAction();
						return { kind: 'completed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.switchSession,
				input: noActionInput,
				title: sessionSwitcherMessages.action,
			}),
		);
		return () => registration.dispose();
	}, [actionRuntime, actionScope, offered, openMenuFromAction]);

	if (!offered) return null;
	const current = rows.find((row) => row.current) ?? null;
	// A dialog follows its Session's latest reading, such as the terminals a stop ends.
	const shownDialog: WorkbenchSessionDialog | null =
		dialog === null || dialog.kind === 'new'
			? dialog
			: { ...dialog, row: rowNamed(dialog.row.name) ?? dialog.row };
	return {
		closeDialog,
		confirm,
		create,
		current,
		dialog: shownDialog,
		menuOpen,
		progress: progressLabel(pending[0]),
		rowProgress: (name) =>
			progressLabel(pending.find((request) => sameSession(request.name, name))),
		openDialog,
		rename,
		rows,
		setMenuOpen,
		setRenameText,
		switchTo,
		triggerReference,
	};
}
