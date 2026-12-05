import { useMemoizedFn } from '@orchbee/foundation/react';
import { type IntlShape, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../../../workbench-keyboard-scopes';
import { useQuickPickKeys } from '../../hooks/useQuickPickKeys';
import type { WorkbenchQuickPickListPort } from '../../model/workbench-quick-pick-list-port';
import type {
	WorkbenchQuickInputSession,
	WorkbenchQuickInputSessions,
} from '../../model/WorkbenchQuickInputSessions';
import { WorkbenchQuickPickViewport } from '../../model/WorkbenchQuickPickViewport';
import { keepFocus } from '../../utils/keepFocus';
import { QuickPickButton } from '../quick-pick-button/QuickPickButton';
import { QuickPickList } from '../quick-pick-list/QuickPickList';
import { SearchBox } from '../search-box/SearchBox';
import { SearchFooter, type SearchFooterHint } from '../search-footer/SearchFooter';
import { useWorkbenchQuickInputFocusReturn } from './hooks/useWorkbenchQuickInputFocusReturn';
import styles from './WorkbenchQuickInputSurface.module.css';

/** An open picker is the narrowest keyboard scope, so its own bindings win while it has focus. */
const QUICK_INPUT_SCOPE: WorkbenchKeyboardScope = { kind: 'quick-input' };

interface WorkbenchQuickInputSurfaceProps {
	/** Whether what shows in front covers an element, which cannot take the keys back then. */
	readonly isCovered: (element: HTMLElement) => boolean;
	/** Which platform's keys a pick's list answers to. */
	readonly platform: KeyboardShortcutPlatform;
	/** Gives the keys to what shows in front, once what held them before the quick input is gone. */
	readonly returnFocus: () => void;
	readonly sessions: WorkbenchQuickInputSessions;
}

/** The current quick input session, placed like unified search; nothing while none is open. */
export function WorkbenchQuickInputSurface({
	isCovered,
	platform,
	returnFocus,
	sessions,
}: WorkbenchQuickInputSurfaceProps): React.ReactNode {
	const session = React.useSyncExternalStore(sessions.subscribe, sessions.getSnapshot);
	// Each session's dialog in turn, which the keys leave once its session ends.
	const surfaceReference = React.useRef<HTMLDivElement>(null);
	useWorkbenchQuickInputFocusReturn(sessions, surfaceReference, isCovered, returnFocus);
	return session === null ? null : (
		<QuickInputSession
			key={session.id}
			platform={platform}
			session={session}
			sessions={sessions}
			surfaceReference={surfaceReference}
		/>
	);
}

/** Right with the cursor at the end of a pick's text, which VS Code's accept in the background is. */
function acceptsInBackground(event: React.KeyboardEvent<HTMLInputElement>): boolean {
	if (event.key !== 'ArrowRight' || event.shiftKey || event.nativeEvent.isComposing) return false;
	const { selectionEnd, selectionStart, value } = event.currentTarget;
	return selectionStart === value.length && selectionEnd === value.length;
}

/** The keys a pick answers to, in order of use. */
function pickHints(intl: IntlShape, many: boolean): readonly SearchFooterHint[] {
	const hint = (keys: readonly string[], label: string): SearchFooterHint => ({ keys, label });
	return [
		hint(['↑', '↓'], intl.formatMessage(workbenchMessages.searchFooterSelect)),
		...(many ? [hint(['Space'], intl.formatMessage(workbenchMessages.searchFooterToggle))] : []),
		hint(['Enter'], intl.formatMessage(workbenchMessages.searchFooterConfirm)),
		hint(['Esc'], intl.formatMessage(workbenchMessages.searchFooterClose)),
	];
}

function QuickInputSession({
	platform,
	session,
	sessions,
	surfaceReference,
}: {
	readonly platform: KeyboardShortcutPlatform;
	readonly session: WorkbenchQuickInputSession;
	readonly sessions: WorkbenchQuickInputSessions;
	readonly surfaceReference: React.RefObject<HTMLDivElement | null>;
}): React.ReactNode {
	const intl = useOrchbeeIntl();
	const scopeReference = React.useRef<HTMLDivElement>(null);
	useWorkbenchKeyboardScope(scopeReference, QUICK_INPUT_SCOPE);
	const listId = React.useId();
	const [viewport] = React.useState(() => new WorkbenchQuickPickViewport());
	const activeId = session.kind === 'pick' ? session.activeId : null;
	const checked = session.kind === 'pick' ? session.checked : null;
	const empty =
		(session.kind === 'pick' ? session.empty : undefined) ??
		intl.formatMessage(workbenchMessages.quickInputNoMatches);
	const label = session.frame.title ?? intl.formatMessage(workbenchMessages.quickInputLabel);
	const prompt = session.kind === 'input' ? session.prompt : undefined;
	const step = session.frame.step;
	const busy = session.frame.busy === true;
	const { selection, validation } = session;
	const fieldButtons = session.kind === 'pick' ? session.fieldButtons : [];
	// The field mounts in the dialog's portal a commit after the session, so it is held as state.
	const [field, setField] = React.useState<HTMLInputElement | null>(null);
	// A part of the field's text the requester selects, as the session opens or as it answers Enter.
	React.useLayoutEffect(() => {
		if (selection !== null) field?.setSelectionRange(selection[0], selection[1]);
	}, [field, selection]);
	const selectedId = session.kind === 'input' && selection === null ? session.id : null;
	// An input opens with its whole value selected, as VS Code's input box does.
	React.useLayoutEffect(() => {
		if (selectedId !== null) field?.select();
	}, [field, selectedId]);
	const onListKey = useQuickPickKeys({
		activate: (itemId) => sessions.activate(session.id, itemId),
		move: (move) => sessions.moveActive(session.id, move),
		platform,
		viewport,
	});
	const [port] = React.useState<WorkbenchQuickPickListPort>(() => ({
		accept: (itemId) => sessions.accept(session.id, itemId),
		acceptInBackground: (itemId) => {
			sessions.acceptInBackground(session.id, itemId);
		},
		activate: (itemId) => sessions.activate(session.id, itemId),
		pressButton: (rowId, buttonId) => sessions.pressButton(session.id, rowId, buttonId),
		toggle: (itemId) => {
			sessions.toggle(session.id, itemId);
		},
	}));

	const onOpenChange = useMemoizedFn(
		(open: boolean, { reason }: { readonly reason: string }): void => {
			// Escape ends any session, on one of its buttons too, which the field's keys do not reach.
			if (open || (session.ignoreFocusOut && reason !== 'escape-key')) return;
			sessions.cancel(session.id);
		},
	);
	const onChange = useMemoizedFn((event: React.ChangeEvent<HTMLInputElement>): void => {
		if (session.kind === 'input') sessions.changeValue(session.id, event.currentTarget.value);
		else sessions.changeFilter(session.id, event.currentTarget.value);
	});
	const onKeyDown = useMemoizedFn((event: React.KeyboardEvent<HTMLInputElement>): void => {
		switch (event.key) {
			case 'Escape':
				sessions.cancel(session.id);
				break;
			case 'Enter':
				if (event.nativeEvent.isComposing) return;
				sessions.accept(session.id);
				break;
			case ' ':
				if (event.nativeEvent.isComposing || !sessions.toggle(session.id)) return;
				break;
			case 'ArrowRight':
				if (!acceptsInBackground(event) || !sessions.acceptInBackground(session.id)) return;
				break;
			default:
				if (session.kind !== 'pick' || !onListKey(event)) return;
		}
		event.preventDefault();
	});
	// Letting go of the keys that opened a pick in quick navigate accepts its active item.
	const onKeyUp = useMemoizedFn((event: React.KeyboardEvent<HTMLInputElement>): void => {
		if (session.kind !== 'pick') return;
		const { altKey, ctrlKey, key, metaKey } = event;
		sessions.keyUp(session.id, { altKey, ctrlKey, key, metaKey });
	});
	const inputHidden = session.kind === 'pick' && session.inputHidden;

	return (
		<SearchBox
			busy={busy}
			busyLabel={intl.formatMessage(workbenchMessages.quickInputBusy)}
			fieldEnd={
				<>
					{fieldButtons.map((button) => (
						<QuickPickButton
							hoverIcon={button.hoverIcon}
							icon={button.icon}
							key={button.id}
							label={button.label}
							// The keys reach it, as VS Code's, where a row's leave them in the field.
							reachable
							onPress={() => sessions.pressFieldButton(session.id, button.id)}
						/>
					))}
					{checked === null ? null : (
						<span className={styles['count']} role='status'>
							{intl.formatMessage(workbenchMessages.quickInputSelectedCount, {
								count: checked.length,
							})}
						</span>
					)}
					{session.kind === 'pick' && session.okButton ? (
						<Button size='sm' onClick={() => sessions.accept(session.id)} onPointerDown={keepFocus}>
							{intl.formatMessage(workbenchMessages.quickInputOk)}
						</Button>
					) : null}
					{session.kind === 'pick' && session.cancelButton ? (
						<Button
							size='sm'
							variant='secondary'
							onClick={() => sessions.cancel(session.id)}
							onPointerDown={keepFocus}
						>
							{intl.formatMessage(workbenchMessages.quickInputCancel)}
						</Button>
					) : null}
				</>
			}
			fieldHidden={inputHidden}
			input={{
				'aria-activedescendant': activeId === null ? undefined : `${listId}-${activeId}`,
				'aria-controls': session.kind === 'pick' ? listId : undefined,
				'aria-expanded': session.kind === 'pick' ? true : undefined,
				'aria-invalid': validation?.severity === 'error' || undefined,
				'aria-label': label,
				onChange,
				onKeyDown,
				onKeyUp,
				placeholder: session.frame.placeholder,
				ref: setField,
				role: session.kind === 'pick' ? 'combobox' : undefined,
				type: session.kind === 'input' && session.password ? 'password' : 'text',
				value: session.kind === 'input' ? session.value : session.filter,
			}}
			label={label}
			scopeReference={scopeReference}
			slot='workbench-quick-input'
			surfaceReference={surfaceReference}
			onOpenChange={onOpenChange}
		>
			{prompt === undefined && step === undefined ? null : (
				<div aria-live='polite' className={styles['frameLine']}>
					{prompt === undefined ? null : <span>{prompt}</span>}
					{step === undefined ? null : (
						<span>{intl.formatMessage(workbenchMessages.quickInputStep, step)}</span>
					)}
				</div>
			)}
			{validation === null ? null : (
				<div
					className={styles['message']}
					data-severity={validation.severity}
					role={validation.severity === 'error' ? 'alert' : 'status'}
				>
					{validation.message}
				</div>
			)}
			{session.kind === 'pick' ? (
				<QuickPickList
					activeId={session.activeId}
					busy={busy}
					busyLabel={intl.formatMessage(workbenchMessages.quickInputBusy)}
					checked={session.checked}
					empty={empty}
					fixedHeight={false}
					followsPointer={session.followsPointer}
					id={listId}
					label={label}
					port={port}
					rows={session.rows}
					viewport={viewport}
				/>
			) : null}
			{/* A field-less quick navigate answers to the keys held, not to these. */}
			{session.kind === 'pick' && !inputHidden ? (
				<SearchFooter hints={pickHints(intl, checked !== null)} />
			) : null}
		</SearchBox>
	);
}
