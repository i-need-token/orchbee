import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import {
	Button,
	Checkbox,
	Dialog,
	DialogContent,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import * as React from 'react';

import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../../../workbench-keyboard-scopes';
import { revealInScrollOwner } from '../../../../utils/revealInScrollOwner';
import type {
	WorkbenchQuickInputSession,
	WorkbenchQuickInputSessions,
} from '../../model/WorkbenchQuickInputSessions';
import { useQuickPickKeys } from './hooks/useQuickPickKeys';
import { useWorkbenchQuickInputFocusReturn } from './hooks/useWorkbenchQuickInputFocusReturn';
import { quickPickSectionLabel } from './utils/quickPickSectionLabel';
import styles from './WorkbenchQuickInputSurface.module.css';

type QuickPickRange = readonly [start: number, end: number];

type QuickPickRow = Extract<WorkbenchQuickInputSession, { readonly kind: 'pick' }>['rows'][number];

type QuickPickButton = QuickPickRow['buttons'][number];

type QuickPickIcon = NonNullable<Extract<QuickPickRow, { readonly kind: 'item' }>['icon']>;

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

/** Keeps the keys in the field as the pointer presses something else of a session. */
function keepFocus(event: React.PointerEvent): void {
	event.preventDefault();
}

/** Right with the cursor at the end of a pick's text, which VS Code's accept in the background is. */
function acceptsInBackground(event: React.KeyboardEvent<HTMLInputElement>): boolean {
	if (event.key !== 'ArrowRight' || event.shiftKey || event.nativeEvent.isComposing) return false;
	const { selectionEnd, selectionStart, value } = event.currentTarget;
	return selectionStart === value.length && selectionEnd === value.length;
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
	const shown = session.kind === 'pick' ? session.rows : [];
	const activeId = session.kind === 'pick' ? session.activeId : null;
	const checked = session.kind === 'pick' ? session.checked : null;
	const hasChoices = shown.some((row) => row.kind === 'item');
	const empty =
		(session.kind === 'pick' ? session.empty : undefined) ??
		intl.formatMessage(workbenchMessages.quickInputNoMatches);
	const label = session.frame.title ?? intl.formatMessage(workbenchMessages.quickInputLabel);
	const prompt = session.kind === 'input' ? session.prompt : undefined;
	const step = session.frame.step;
	const busy = session.frame.busy === true;
	const { selection, validation } = session;
	const fieldButtons = session.kind === 'pick' ? session.fieldButtons : [];
	// The field and the list mount in the dialog's portal a commit after the session, so they are
	// held as state.
	const [field, setField] = React.useState<HTMLInputElement | null>(null);
	const [results, setResults] = React.useState<HTMLDivElement | null>(null);
	// A part of the field's text the requester selects, as the session opens or as it answers Enter.
	React.useLayoutEffect(() => {
		if (selection !== null) field?.setSelectionRange(selection[0], selection[1]);
	}, [field, selection]);
	const selectedId = session.kind === 'input' && selection === null ? session.id : null;
	// An input opens with its whole value selected, as VS Code's input box does.
	React.useLayoutEffect(() => {
		if (selectedId !== null) field?.select();
	}, [field, selectedId]);
	// The active item stays in sight as the list opens on it and as the keys move it, through a list
	// longer than the view, with its section's label while it is the section's first.
	React.useLayoutEffect(() => {
		const active =
			activeId === null || results === null
				? null
				: results.ownerDocument.getElementById(`${listId}-${activeId}`);
		if (results === null || active === null) return;
		const sectionLabel = quickPickSectionLabel(active);
		if (sectionLabel !== null) revealInScrollOwner(results, sectionLabel);
		revealInScrollOwner(results, active);
	}, [activeId, listId, results]);
	const onListKey = useQuickPickKeys({ list: results, platform, session, sessions });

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
				if (!onListKey(event)) return;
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
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				aria-label={label}
				className={styles['surface']}
				data-slot='workbench-quick-input'
				finalFocus={false}
				ref={surfaceReference}
				showCloseButton={false}
			>
				<div className={styles['scope']} ref={scopeReference}>
					<div className={styles['inputRegion']} data-hidden={inputHidden ? '' : undefined}>
						<ProductIcon name='search' />
						<input
							aria-activedescendant={activeId === null ? undefined : `${listId}-${activeId}`}
							aria-controls={session.kind === 'pick' ? listId : undefined}
							aria-expanded={session.kind === 'pick' ? true : undefined}
							aria-invalid={validation?.severity === 'error' || undefined}
							aria-label={label}
							autoComplete='off'
							autoFocus
							className={styles['input']}
							placeholder={session.frame.placeholder}
							readOnly={inputHidden}
							ref={setField}
							role={session.kind === 'pick' ? 'combobox' : undefined}
							spellCheck={false}
							type={session.kind === 'input' && session.password ? 'password' : 'text'}
							value={session.kind === 'input' ? session.value : session.filter}
							onChange={onChange}
							onKeyDown={onKeyDown}
							onKeyUp={onKeyUp}
						/>
						{fieldButtons.map((button) => (
							<PickButton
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
							<Button
								size='sm'
								onClick={() => sessions.accept(session.id)}
								onPointerDown={keepFocus}
							>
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
					</div>
					{prompt === undefined && step === undefined && !busy ? null : (
						<div aria-live='polite' className={styles['frameLine']}>
							{prompt === undefined ? null : <span>{prompt}</span>}
							{step === undefined ? null : (
								<span>{intl.formatMessage(workbenchMessages.quickInputStep, step)}</span>
							)}
							{busy ? <span>{intl.formatMessage(workbenchMessages.quickInputBusy)}</span> : null}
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
						<div
							aria-label={label}
							aria-multiselectable={checked === null ? undefined : true}
							className={styles['results']}
							id={listId}
							ref={setResults}
							role='listbox'
						>
							{!hasChoices && !busy ? (
								<div className={styles['empty']}>{empty}</div>
							) : (
								shown.map((row, index) =>
									row.kind === 'separator' ? (
										<div
											className={styles['section']}
											key={`separator-${String(index)}`}
											role='presentation'
										>
											<span className={styles['sectionLabel']}>{row.label}</span>
											{row.description === undefined ? null : (
												<span className={styles['sectionDescription']}>{row.description}</span>
											)}
											<RowButtons
												buttons={row.buttons}
												onPress={(buttonId) => {
													if (row.id !== null) sessions.pressButton(session.id, row.id, buttonId);
												}}
											/>
										</div>
									) : (
										<div
											aria-label={row.accessibleName}
											aria-selected={checked?.includes(row.id) ?? row.id === activeId}
											className={styles['row']}
											data-checks={checked === null ? undefined : ''}
											data-highlighted={row.id === activeId}
											id={`${listId}-${row.id}`}
											key={row.id}
											role='option'
											onAuxClick={(event) => {
												if (event.button === 1) sessions.acceptInBackground(session.id, row.id);
											}}
											onClick={() => {
												if (checked === null) sessions.accept(session.id, row.id);
												else sessions.toggle(session.id, row.id);
											}}
											onPointerDown={keepFocus}
										>
											<span className={styles['rowIcon']}>
												{checked === null ? null : (
													<Checkbox
														aria-hidden
														checked={checked.includes(row.id)}
														className={styles['check']}
														readOnly
														tabIndex={-1}
													/>
												)}
												<RowIcon icon={row.icon} />
											</span>
											<span
												className={styles['rowContent']}
												data-italic={row.italic ? '' : undefined}
											>
												<span className={styles['rowLabel']}>
													<HighlightedText ranges={row.highlights.label} text={row.label} />
												</span>
												{row.description === undefined ? null : (
													<span className={styles['rowDescription']}>
														<HighlightedText
															ranges={row.highlights.description}
															text={row.description}
														/>
													</span>
												)}
											</span>
											{row.keys === undefined && row.buttons.length === 0 ? null : (
												<span className={styles['rowEnd']}>
													{row.keys === undefined ? null : <Kbd>{row.keys}</Kbd>}
													<RowButtons
														buttons={row.buttons}
														onPress={(buttonId) =>
															sessions.pressButton(session.id, row.id, buttonId)
														}
													/>
												</span>
											)}
										</div>
									),
								)
							)}
						</div>
					) : null}
				</div>
			</DialogContent>
		</Dialog>
	);
}

function RowIcon({ icon }: { readonly icon: QuickPickIcon | undefined }): React.ReactNode {
	if (icon === undefined) return null;
	return icon.kind === 'file' ? (
		<FileIcon name={icon.name} path={icon.path} />
	) : (
		<ProductIcon name={icon.name} />
	);
}

/** A row's text with the spans the query matched highlighted, as VS Code's quick pick draws them. */
function HighlightedText({
	ranges,
	text,
}: {
	readonly ranges: readonly QuickPickRange[] | undefined;
	readonly text: string;
}): React.ReactNode {
	if (ranges === undefined || ranges.length === 0) return text;
	const parts: React.ReactNode[] = [];
	let position = 0;
	for (const [start, end] of ranges) {
		if (end <= start || end <= position) continue;
		const from = Math.max(position, start);
		if (position < from) parts.push(text.slice(position, from));
		parts.push(
			<span className={styles['highlight']} key={from}>
				{text.slice(from, end)}
			</span>,
		);
		position = end;
	}
	if (position < text.length) parts.push(text.slice(position));
	return parts;
}

/**
 * The buttons at a row's end, shown while the row is active or under the pointer, or always where the
 * pointer changes their icon.
 */
function RowButtons({
	buttons,
	onPress,
}: {
	readonly buttons: readonly QuickPickButton[];
	readonly onPress: (buttonId: string) => void;
}): React.ReactNode {
	return buttons.length === 0 ? null : (
		<span className={styles['rowButtons']}>
			{buttons.map(({ hoverIcon, icon, id, label }) => (
				<PickButton
					hoverIcon={hoverIcon}
					icon={icon}
					key={id}
					label={label}
					onPress={() => onPress(id)}
				/>
			))}
		</span>
	);
}

/** A button of a pick, whose press keeps the keys in the field and does not choose a row. */
function PickButton({
	hoverIcon,
	icon,
	label,
	onPress,
	reachable = false,
}: {
	readonly hoverIcon: ProductIconName | undefined;
	readonly icon: ProductIconName;
	readonly label: string;
	readonly onPress: () => void;
	/** Whether Tab reaches it. */
	readonly reachable?: boolean;
}): React.ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						className={styles['rowButton']}
						data-rests={hoverIcon === undefined ? undefined : ''}
						size='icon-xs'
						tabIndex={reachable ? undefined : -1}
						variant='ghost'
						onClick={(event) => {
							event.stopPropagation();
							onPress();
						}}
						onPointerDown={keepFocus}
					/>
				}
			>
				{hoverIcon === undefined ? (
					<ProductIcon name={icon} />
				) : (
					<>
						<span className={styles['restIcon']}>
							<ProductIcon name={icon} />
						</span>
						<span className={styles['hoverIcon']}>
							<ProductIcon name={hoverIcon} />
						</span>
					</>
				)}
			</TooltipTrigger>
			<TooltipContent side='bottom'>{label}</TooltipContent>
		</Tooltip>
	);
}
