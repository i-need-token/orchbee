import {
	Button,
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	Input,
	Kbd,
} from '@orchbee/ui/components';
import * as React from 'react';

import { ColorPickerButton, shownCssColor, useColorPickerMessages } from '../../../color-picker';
import {
	machineSwatchColor,
	newMachineColor,
	parseMachineCustomColor,
} from '../../../machine-color';
import { useTerminalSettingsMachines } from '../../hooks/useTerminalSettingsMachines';
import type {
	TerminalSettingsMachineColor,
	TerminalSettingsMachines,
	TerminalSettingsMachinesView,
} from '../../types/terminal-settings-surface';
import { MachineAddProgress } from '../machine-add-progress/MachineAddProgress';
import styles from './MachineAddDialog.module.css';

/** The longest address or command the field takes, as the machines process does. */
const ADDRESS_LIMIT = 4096;

interface MachineAddDialogProps {
	readonly machines: TerminalSettingsMachines;
}

interface MachineAddFormProps {
	readonly add: TerminalSettingsMachinesView['add'];
	/** Whether a login question stands over the form. */
	readonly asking: boolean;
	readonly form: NonNullable<TerminalSettingsMachinesView['add']['form']>;
	readonly machines: TerminalSettingsMachines;
	/** The colors of the machines there already are, which a new one's stands apart from. */
	readonly taken: readonly TerminalSettingsMachineColor[];
}

/** Scrolls the highlighted host into the list's view. */
function reveal(element: HTMLDivElement | null): void {
	element?.scrollIntoView({ block: 'nearest' });
}

/**
 * Add Machine, over whatever the window shows, while the machines process says its form shows. The
 * add is the process's: closing the form of one whose checks or install run leaves it going.
 */
export function MachineAddDialog({ machines }: MachineAddDialogProps): React.ReactNode {
	const view = useTerminalSettingsMachines(machines);
	const form = view?.add.form;
	if (view === null || form === undefined || form === null || !form.shown) return null;
	return (
		<MachineAddForm
			add={view.add}
			asking={view.login !== null}
			form={form}
			machines={machines}
			taken={view.machines.map((entry) => entry.color)}
		/>
	);
}

/**
 * The form, as the TUI's adds: the color before the address on one line, a random one until the
 * person picks another, then what was read of a command, the SSH config hosts, one a line in a list
 * that scrolls, any of which the address takes, and the line that says the machine is kept on this
 * computer's version. No name is asked: the machine takes its host's, and its page renames it. Add
 * runs the eight checks and names the one running; a login question opens over the form. A failed
 * check names itself and gives the add up; editing the address asks again. A press beside the form
 * closes nothing. While the checks or the install run, one button ends the add and the other,
 * which Escape and the close button do too, leaves it in the background.
 */
function MachineAddForm({
	add,
	asking,
	form,
	machines,
	taken,
}: MachineAddFormProps): React.ReactNode {
	const colorMessages = useColorPickerMessages();
	const formId = React.useId();
	const addressId = React.useId();
	const addressNoteId = React.useId();
	const hostsId = React.useId();
	const hostsLabelId = React.useId();
	const statusId = React.useId();
	const addressField = React.useRef<HTMLInputElement>(null);
	const { labels } = add;
	const [address, setAddress] = React.useState(form.address);
	// An add already asked for keeps its color; a new one takes one apart from the others.
	const [color, setColor] = React.useState<TerminalSettingsMachineColor>(() =>
		form.address === ''
			? newMachineColor(
					taken
						.map(
							(other) => parseMachineCustomColor(other) ?? shownCssColor(machineSwatchColor(other)),
						)
						.filter((other) => other !== null),
				)
			: form.color,
	);
	// The host Down and Up move to while the address keeps the keyboard, as the TUI's form does.
	const [highlight, setHighlight] = React.useState<number | null>(null);
	const [submitted, setSubmitted] = React.useState<string | null>(
		form.address === '' ? null : form.address,
	);
	const running = form.running;
	// The address gives up the keyboard while the checks run, as a disabled field does, and to a login
	// question. Once the checks have ended and nothing asks, it takes the keyboard back unless
	// something else holds it, so Enter runs what the form offers then, such as Install.
	React.useEffect(() => {
		const field = addressField.current;
		if (asking || running || field === null) return;
		const { activeElement, body } = field.ownerDocument;
		if (activeElement === null || activeElement === body) field.focus();
	}, [asking, running]);
	const hosts = form.hosts;
	// What the process reports describes the address last added, not one edited since.
	const current = submitted !== null && submitted === address;
	const status = current ? form.status : null;
	const lines = current ? form.lines : [];
	const problem = current ? form.problem : null;
	const blocked = current && form.blocked;
	const highlighted = highlight === null ? undefined : hosts[highlight];
	const optionId = (index: number): string => `${hostsId}-${index}`;
	// The process reads the text back: what of a command it took, and what it does not keep.
	const type = (text: string): void => {
		setAddress(text);
		machines.request({ act: 'add-read', address: text });
	};
	const take = (host: string): void => {
		type(host);
		setHighlight(null);
		addressField.current?.focus();
	};
	const submit = (): void => {
		if (running || blocked) return;
		// A press on Add leaves the keys where Enter does, so a refused address is corrected at once.
		addressField.current?.focus();
		setSubmitted(address);
		machines.request({ act: 'add', address, color });
	};
	const leave = (): void => machines.request({ act: running ? 'add-hide' : 'add-close' });
	const read = address === '' ? null : form.read;
	const addressProblem = problem?.field === 'address' ? problem.text : null;
	const formProblem = problem !== null && problem.field === null ? problem.text : null;
	return (
		<Dialog
			open
			disablePointerDismissal
			onOpenChange={(open) => {
				if (!open) leave();
			}}
		>
			<DialogContent
				closeLabel={running ? labels.background : labels.cancel}
				data-slot='machine-add-dialog'
				initialFocus={addressField}
			>
				<DialogHeader className={styles['header']}>
					<DialogTitle className={styles['title']}>{labels.title}</DialogTitle>
				</DialogHeader>
				<form
					className={styles['body']}
					id={formId}
					onSubmit={(event) => {
						event.preventDefault();
						submit();
					}}
				>
					<div className={styles['field']}>
						<label className={styles['label']} htmlFor={addressId}>
							{labels.address}
						</label>
						<div className={styles['target']}>
							<ColorPickerButton
								align='start'
								color={machineSwatchColor(color)}
								disabled={running}
								messages={colorMessages}
								onColor={(picked) => setColor(parseMachineCustomColor(picked) ?? color)}
							/>
							<Input
								ref={addressField}
								aria-activedescendant={highlight === null ? undefined : optionId(highlight)}
								aria-autocomplete='list'
								aria-controls={hosts.length === 0 ? undefined : hostsId}
								aria-describedby={addressProblem === null ? undefined : addressNoteId}
								aria-expanded={hosts.length > 0}
								aria-invalid={addressProblem !== null || undefined}
								autoComplete='off'
								disabled={running}
								id={addressId}
								maxLength={ADDRESS_LIMIT}
								placeholder={labels.example}
								role='combobox'
								spellCheck={false}
								value={address}
								onChange={(event) => {
									type(event.currentTarget.value);
									setHighlight(null);
								}}
								onPaste={(event) => {
									// A field drops line breaks, which would join the words of a command copied
									// over several lines.
									const pasted = event.clipboardData.getData('text').trim();
									if (!/[\r\n]/u.test(pasted)) return;
									event.preventDefault();
									const { selectionEnd, selectionStart, value } = event.currentTarget;
									const start = selectionStart ?? value.length;
									const spaced = pasted.replaceAll(/\r?\n|\r/gu, ' ');
									const next = value.slice(0, start) + spaced + value.slice(selectionEnd ?? start);
									type(next.slice(0, ADDRESS_LIMIT));
									setHighlight(null);
								}}
								onKeyDown={(event) => {
									if (event.nativeEvent.isComposing || hosts.length === 0) return;
									if (event.key === 'ArrowDown') {
										event.preventDefault();
										setHighlight((at) => (at === null ? 0 : Math.min(at + 1, hosts.length - 1)));
									} else if (event.key === 'ArrowUp') {
										event.preventDefault();
										setHighlight((at) => (at === null || at === 0 ? null : at - 1));
									} else if (event.key === 'Enter' && highlighted !== undefined) {
										// Enter takes the highlighted host; the next Enter adds it.
										event.preventDefault();
										take(highlighted.host);
									}
								}}
							/>
						</div>
						{addressProblem === null ? null : (
							<p className={styles['error']} id={addressNoteId} role='alert'>
								{addressProblem}
							</p>
						)}
						{read === null ? null : (
							<div aria-live='polite' className={styles['read']}>
								<p className={styles['help']}>{read.summary}</p>
								{read.leftOut === null ? null : <p className={styles['help']}>{read.leftOut}</p>}
							</div>
						)}
					</div>
					{hosts.length === 0 ? null : (
						<div className={styles['field']}>
							<span className={styles['label']} id={hostsLabelId}>
								{labels.hosts}
							</span>
							{/* The address keeps the keyboard; a click takes the host into it. */}
							<div
								aria-labelledby={hostsLabelId}
								className={styles['hosts']}
								id={hostsId}
								role='listbox'
								onMouseDown={(event) => event.preventDefault()}
							>
								{hosts.map((entry, index) => (
									<div
										key={entry.host}
										ref={index === highlight ? reveal : undefined}
										aria-disabled={running || undefined}
										aria-selected={index === highlight}
										className={styles['host']}
										data-highlighted={index === highlight}
										id={optionId(index)}
										role='option'
										onClick={() => {
											if (!running) take(entry.host);
										}}
									>
										{entry.label}
									</div>
								))}
							</div>
						</div>
					)}
					<p className={styles['help']}>{labels.follows}</p>
					{status === null && formProblem === null ? null : (
						<div aria-live='polite' className={styles['status']} id={statusId}>
							{formProblem === null ? null : <p className={styles['error']}>{formProblem}</p>}
							{status === null ? null : <p className={styles[status.tone]}>{status.text}</p>}
							{status === null || form.progress === null || !running ? null : (
								<MachineAddProgress label={status.text} progress={form.progress} />
							)}
							{lines.map((line) => (
								<p key={line} className={styles['help']}>
									{line}
								</p>
							))}
						</div>
					)}
				</form>
				<DialogFooter>
					<Button
						className={styles['action']}
						type='button'
						variant='outline'
						onClick={() => machines.request({ act: 'add-close' })}
					>
						{running ? labels.cancelAdd : labels.cancel}
						{running ? null : (
							<Kbd aria-hidden='true' className={styles['shortcut']}>
								Esc
							</Kbd>
						)}
					</Button>
					{running ? (
						<Button className={styles['action']} type='button' onClick={leave}>
							{labels.background}
							<Kbd aria-hidden='true' className={styles['shortcut']}>
								Esc
							</Kbd>
						</Button>
					) : (
						<Button className={styles['action']} disabled={blocked} form={formId} type='submit'>
							{current ? form.submit : labels.add}
							<Kbd aria-hidden='true' className={styles['shortcut']}>
								Enter
							</Kbd>
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
