import { sessionSwitcherMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import {
	Button,
	Dialog,
	DialogContent,
	Field,
	FieldDescription,
	FieldLabel,
	Input,
	ProductIcon,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from '@orchbee/ui/components';
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';

import type {
	WorkbenchSessionCreationRefusal,
	WorkbenchSessionDraft,
	WorkbenchSessionSwitcherRow,
} from '../../../../hooks/useWorkbenchSessionSwitcher';
import {
	labelTooLong,
	sessionNameProblem,
	typedLabel,
	type SessionNameProblem,
} from '../../../../model/workbench-session-rows';
import { ResourceDialogFooter } from '../../../resource-dialog-footer/ResourceDialogFooter';
import { ResourceDialogForm } from '../../../resource-dialog-form/ResourceDialogForm';
import { ResourceDialogHeader } from '../../../resource-dialog-header/ResourceDialogHeader';
import styles from './SessionNewDialog.module.css';

/** Defaults' value in the Starting point list, which no Session name can spell. */
const DEFAULTS = ' defaults';

type FieldName = 'label' | 'name';

interface SessionNewDialogProps {
	readonly finalFocus: () => HTMLElement | null;
	readonly onCancel: () => void;
	/** Creates the Session; settles with why it was not created, or null once it was. */
	readonly onCreate: (
		draft: WorkbenchSessionDraft,
	) => Promise<WorkbenchSessionCreationRefusal | null>;
	/** This computer's Sessions, in the switcher's order, which the new one can copy. */
	readonly sessions: readonly Pick<WorkbenchSessionSwitcherRow, 'label' | 'name'>[];
}

function nameProblemMessage(intl: IntlShape, problem: SessionNameProblem): string {
	switch (problem.kind) {
		case 'characters':
			return intl.formatMessage(sessionSwitcherMessages.newNameCharacters);
		case 'dot':
			return intl.formatMessage(sessionSwitcherMessages.newNameDot);
		case 'required':
			return intl.formatMessage(sessionSwitcherMessages.newNameRequired);
		case 'reserved':
			return intl.formatMessage(sessionSwitcherMessages.newNameReserved, { name: problem.name });
		case 'taken':
			return intl.formatMessage(sessionSwitcherMessages.newNameTaken, { name: problem.name });
		case 'too-long':
			return intl.formatMessage(sessionSwitcherMessages.newNameTooLong);
	}
}

/**
 * New Session: its name and what it starts from, and a display name for a person who adds one. A
 * field says why it is refused once it is left or the form is submitted, and Create focuses the
 * first refused field. The form stays while the Client creates the Session, and keeps what was typed
 * when it refuses.
 */
export function SessionNewDialog({
	finalFocus,
	onCancel,
	onCreate,
	sessions,
}: SessionNewDialogProps): ReactNode {
	const intl = useOrchbeeIntl();
	const formId = useId();
	const nameId = useId();
	const labelId = useId();
	const sourceId = useId();
	const failureId = useId();
	// Not `autoFocus`: the menu this opens from returns focus as it closes, after that has run.
	const nameInput = useRef<HTMLInputElement>(null);
	const labelInput = useRef<HTMLInputElement>(null);
	const [name, setName] = useState('');
	const [label, setLabel] = useState('');
	const [labelShown, setLabelShown] = useState(false);
	const [source, setSource] = useState(DEFAULTS);
	const [validated, setValidated] = useState<ReadonlySet<FieldName>>(new Set());
	const [creating, setCreating] = useState(false);
	const [failed, setFailed] = useState(false);
	// Names the Client refused as taken, which the list did not show yet.
	const [refusedNames, setRefusedNames] = useState<readonly string[]>([]);
	const validate = (field: FieldName) =>
		setValidated((current) => (current.has(field) ? current : new Set([...current, field])));
	const nameProblem = sessionNameProblem(name, [
		...sessions,
		...refusedNames.map((refused) => ({ name: refused })),
	]);
	const labelProblem = labelTooLong(label);
	const copy = source === DEFAULTS ? null : source;

	const field = ({
		autoFocus,
		code,
		help,
		id,
		input,
		labelText,
		problem,
		setValue,
		value,
		which,
	}: {
		readonly autoFocus?: boolean;
		readonly code: boolean;
		readonly help: string;
		readonly id: string;
		readonly input: RefObject<HTMLInputElement | null>;
		readonly labelText: string;
		readonly problem: string | null;
		readonly setValue: (value: string) => void;
		readonly value: string;
		readonly which: FieldName;
	}): ReactNode => {
		// While the create runs, the list can already hold the Session it makes; that is no problem.
		const shown = validated.has(which) && !creating ? problem : null;
		const descriptionId = `${id}-description`;
		return (
			<Field data-invalid={shown !== null || undefined}>
				<FieldLabel htmlFor={id}>{labelText}</FieldLabel>
				<Input
					aria-describedby={descriptionId}
					aria-invalid={shown !== null || undefined}
					aria-required={which === 'name' || undefined}
					autoCapitalize='off'
					autoComplete='off'
					autoCorrect='off'
					autoFocus={autoFocus}
					data-code-like={code || undefined}
					id={id}
					ref={input}
					readOnly={creating}
					spellCheck={false}
					value={value}
					onBlur={() => validate(which)}
					onChange={(event) => {
						setFailed(false);
						setValue(event.currentTarget.value);
					}}
				/>
				{shown === null ? (
					<FieldDescription id={descriptionId}>{help}</FieldDescription>
				) : (
					<p className={styles['error']} id={descriptionId} role='alert'>
						{shown}
					</p>
				)}
			</Field>
		);
	};

	const items = [
		{ label: intl.formatMessage(sessionSwitcherMessages.newDefaults), value: DEFAULTS },
		...sessions.map((session) => ({
			label: intl.formatMessage(sessionSwitcherMessages.newCopyOf, { session: session.label }),
			value: session.name,
		})),
	];

	return (
		<Dialog
			disablePointerDismissal
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
			open
		>
			<DialogContent
				closeLabel={intl.formatMessage(sessionSwitcherMessages.close)}
				data-slot='session-new-dialog'
				finalFocus={finalFocus}
				initialFocus={nameInput}
			>
				<ResourceDialogHeader title={intl.formatMessage(sessionSwitcherMessages.newTitle)} />
				<ResourceDialogForm
					id={formId}
					onSubmit={() => {
						if (creating) return;
						if (nameProblem !== null || labelProblem) {
							setValidated(new Set<FieldName>(['label', 'name']));
							(nameProblem === null ? labelInput : nameInput).current?.focus();
							return;
						}
						setCreating(true);
						setFailed(false);
						const typedName = name;
						void onCreate({ copy, label: typedLabel(label), name: typedName }).then((refusal) => {
							setCreating(false);
							if (refusal === 'taken') {
								setRefusedNames((current) => [...current, typedName]);
								validate('name');
								nameInput.current?.focus();
							} else if (refusal === 'failed') {
								setFailed(true);
							}
						});
					}}
					submitDisabled={creating}
				>
					{field({
						code: true,
						help: intl.formatMessage(sessionSwitcherMessages.newNameHelp),
						id: nameId,
						input: nameInput,
						labelText: intl.formatMessage(sessionSwitcherMessages.newName),
						problem: nameProblem === null ? null : nameProblemMessage(intl, nameProblem),
						setValue: setName,
						value: name,
						which: 'name',
					})}
					{labelShown ? (
						field({
							// It takes the place of the button that was pressed, and the keyboard with it.
							autoFocus: true,
							code: false,
							help: intl.formatMessage(sessionSwitcherMessages.newLabelHelp),
							id: labelId,
							input: labelInput,
							labelText: intl.formatMessage(sessionSwitcherMessages.newLabel),
							problem: labelProblem
								? intl.formatMessage(sessionSwitcherMessages.labelTooLong)
								: null,
							setValue: setLabel,
							value: label,
							which: 'label',
						})
					) : (
						<Button
							className={styles['add']}
							disabled={creating}
							size='xs'
							type='button'
							variant='ghost'
							onClick={() => setLabelShown(true)}
							// Leaving Name can show its problem, which would move this from under the press.
							onMouseDown={(event) => event.preventDefault()}
						>
							<ProductIcon name='add' />
							{intl.formatMessage(sessionSwitcherMessages.newAddLabel)}
						</Button>
					)}
					<Field>
						<FieldLabel htmlFor={sourceId}>
							{intl.formatMessage(sessionSwitcherMessages.newFrom)}
						</FieldLabel>
						<Select
							items={items}
							disabled={creating}
							value={source}
							onValueChange={(value) => {
								if (typeof value === 'string') setSource(value);
							}}
						>
							<SelectTrigger className={styles['source']} id={sourceId}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{items.map((item) => (
									<SelectItem key={item.value} value={item.value}>
										{item.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						{copy === null ? null : (
							<FieldDescription>
								{intl.formatMessage(sessionSwitcherMessages.newCopyHelp)}
							</FieldDescription>
						)}
					</Field>
					{failed ? (
						<p className={styles['error']} id={failureId} role='alert'>
							{intl.formatMessage(sessionSwitcherMessages.createFailed)}
						</p>
					) : null}
				</ResourceDialogForm>
				<ResourceDialogFooter
					cancelLabel={intl.formatMessage(sessionSwitcherMessages.cancel)}
					formId={formId}
					onCancel={onCancel}
					submitDisabled={creating}
					showSubmitShortcut={!creating}
					submitLabel={intl.formatMessage(
						creating ? sessionSwitcherMessages.creating : sessionSwitcherMessages.newSubmit,
					)}
				/>
			</DialogContent>
		</Dialog>
	);
}
