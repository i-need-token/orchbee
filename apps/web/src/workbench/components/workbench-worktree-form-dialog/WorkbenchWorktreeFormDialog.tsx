import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import {
	Button,
	Dialog,
	DialogContent,
	Field,
	FieldDescription,
	FieldLabel,
	Input,
	ProductIcon,
} from '@orchbee/ui/components';
import {
	WorkbenchDirectoryPathSchema,
	WorktreeReferenceSchema,
	worktreePathExample,
} from '@orchbee/workbench-client-protocol';
import {
	useId,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode,
	type RefObject,
} from 'react';

import { readWorktreePath, type UserSettingsControl } from '../../../user-settings';
import type { WorkbenchWorktreeFormAnswer } from '../../types/workbench-worktree-form';
import { ResourceDialogForm } from '../resource-dialog-form/ResourceDialogForm';
import { ResourceDialogFooter } from '../resource-dialog-footer/ResourceDialogFooter';
import { ResourceDialogHeader } from '../resource-dialog-header/ResourceDialogHeader';
import styles from './WorkbenchWorktreeFormDialog.module.css';

const MAXIMUM_REFERENCE_BYTES = 1024;
const utf8 = new TextEncoder();

type FieldName = 'base' | 'branch' | 'path';
type Refusal = 'invalid' | 'too-long';

interface WorkbenchWorktreeFormDialogProps {
	/** The Branch field's starting text: blank, or the branch Start Agent proposes. */
	readonly branch: string;
	readonly finalFocus?: (() => HTMLElement | null) | undefined;
	/** Cancel, Escape, the close button and the backdrop. */
	readonly onCancel: () => void;
	readonly onOpenLocationSetting?: (() => void) | undefined;
	readonly visible?: boolean;
	readonly onSubmit: (answer: WorkbenchWorktreeFormAnswer) => void;
	/** The repository's main checkout, once Git reports it; until then the location shows the rule. */
	readonly repositoryRoot: string | null;
	readonly settings?: UserSettingsControl | undefined;
}

const noSubscription = () => () => undefined;

/** Why a field's text cannot be sent, by the TUI's rule; blank takes the field's default. */
function refusal(text: string): Refusal | null {
	if (text === '') return null;
	if (utf8.encode(text).length > MAXIMUM_REFERENCE_BYTES) return 'too-long';
	return WorktreeReferenceSchema.safeParse(text).success ? null : 'invalid';
}

/**
 * Defaults come from the Session at creation time. Only explicit overrides leave the form. The
 * location line shows where the checkout goes as the person types: the exact folder they gave, or
 * the one `worktrees.path` gives this repository and branch.
 */
export function WorkbenchWorktreeFormDialog({
	branch: initialBranch,
	finalFocus,
	onCancel,
	onOpenLocationSetting,
	onSubmit,
	repositoryRoot,
	visible = true,
	settings,
}: WorkbenchWorktreeFormDialogProps): ReactNode {
	const intl = useOrchbeeIntl();
	const formId = useId();
	const branchId = useId();
	const baseId = useId();
	const pathId = useId();
	const snapshot = useSyncExternalStore(
		settings?.subscribe ?? noSubscription,
		() => settings?.getSnapshot().snapshot ?? null,
		() => null,
	);
	const pattern = readWorktreePath(snapshot);
	const [expanded, setExpanded] = useState(false);
	const options = useRef<HTMLDetailsElement>(null);
	// Not `autoFocus`: the menu this opens from returns focus as it closes, after that has run.
	const branchInput = useRef<HTMLInputElement>(null);
	const baseInput = useRef<HTMLInputElement>(null);
	const pathInput = useRef<HTMLInputElement>(null);
	const [branch, setBranch] = useState(initialBranch);
	const [base, setBase] = useState('');
	const [path, setPath] = useState('');
	const [validated, setValidated] = useState<ReadonlySet<FieldName>>(new Set());
	const validate = (field: FieldName) =>
		setValidated((current) => (current.has(field) ? current : new Set([...current, field])));
	const errors: Record<FieldName, Refusal | null> = {
		base: refusal(base),
		branch: refusal(branch),
		path: path === '' || WorkbenchDirectoryPathSchema.safeParse(path).success ? null : 'invalid',
	};
	let location: string | null = null;
	if (path !== '' && errors.path === null) location = path;
	else if (pattern !== null && repositoryRoot === null) location = pattern;
	else if (pattern !== null && repositoryRoot !== null) {
		const named = branch !== '' && errors.branch === null;
		location = worktreePathExample(pattern, repositoryRoot, named ? branch : null);
	}
	// The Session's rule gives this repository no folder, so creating without a path would fail.
	const unplaceable = location === null && pattern !== null && repositoryRoot !== null;
	const message = (field: FieldName, cause: Refusal): string => {
		if (field === 'path') return intl.formatMessage(workbenchMessages.worktreeFormPathInvalid);
		if (cause === 'too-long') return intl.formatMessage(workbenchMessages.worktreeFormTooLong);
		return intl.formatMessage(
			field === 'branch'
				? workbenchMessages.worktreeFormBranchInvalid
				: workbenchMessages.worktreeFormBaseInvalid,
		);
	};

	const field = (
		name: FieldName,
		{
			help,
			id,
			input,
			label,
			placeholder,
			setValue,
			value,
		}: {
			readonly help?: string | undefined;
			readonly id: string;
			readonly input: RefObject<HTMLInputElement | null>;
			readonly label: string;
			readonly placeholder?: string | undefined;
			readonly setValue: (value: string) => void;
			readonly value: string;
		},
	): ReactNode => {
		const error = validated.has(name) ? errors[name] : null;
		const descriptionId = `${id}-description`;
		let description: ReactNode = null;
		if (error !== null) {
			description = (
				<p className={styles['error']} id={descriptionId} role='alert'>
					{message(name, error)}
				</p>
			);
		} else if (help !== undefined) {
			description = <FieldDescription id={descriptionId}>{help}</FieldDescription>;
		}
		return (
			<Field data-invalid={error !== null || undefined}>
				<FieldLabel htmlFor={id}>{label}</FieldLabel>
				<Input
					aria-describedby={description === null ? undefined : descriptionId}
					aria-invalid={error !== null || undefined}
					autoCapitalize='off'
					autoComplete='off'
					autoCorrect='off'
					data-code-like='true'
					id={id}
					placeholder={placeholder}
					ref={input}
					spellCheck={false}
					value={value}
					onBlur={() => validate(name)}
					onChange={(event) => setValue(event.currentTarget.value)}
				/>
				{description}
			</Field>
		);
	};

	// Leave the draft mounted while Settings owns focus.
	if (!visible) return null;
	return (
		<Dialog
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
			open
		>
			<DialogContent
				className={styles['surface']}
				closeLabel={intl.formatMessage(workbenchMessages.resourceClose)}
				data-slot='workbench-worktree-form-dialog'
				finalFocus={finalFocus}
				initialFocus={branchInput}
			>
				<ResourceDialogHeader title={intl.formatMessage(workbenchMessages.worktreeFormTitle)} />
				<ResourceDialogForm
					id={formId}
					onSubmit={() => {
						if (errors.branch === null && errors.base === null && errors.path === null) {
							onSubmit({
								base: base === '' ? null : base,
								branch: branch === '' ? null : branch,
								...(path === '' ? {} : { path }),
							});
							return;
						}
						setValidated(new Set<FieldName>(['base', 'branch', 'path']));
						if (errors.branch !== null) {
							branchInput.current?.focus();
							return;
						}
						if (options.current !== null) options.current.open = true;
						(errors.base === null ? pathInput : baseInput).current?.focus();
					}}
					submitDisabled={false}
				>
					{field('branch', {
						help: intl.formatMessage(workbenchMessages.worktreeFormBranchHelp),
						id: branchId,
						input: branchInput,
						label: intl.formatMessage(workbenchMessages.worktreeFormBranch),
						setValue: setBranch,
						value: branch,
					})}
					{location === null && !unplaceable ? null : (
						<div className={styles['location']}>
							{unplaceable ? (
								<p className={styles['error']}>
									{intl.formatMessage(workbenchMessages.worktreeFormLocationUnavailable)}
								</p>
							) : (
								<FieldDescription>
									{intl.formatMessage(workbenchMessages.worktreeFormLocation, { path: location })}
								</FieldDescription>
							)}
							{onOpenLocationSetting === undefined || pattern === null ? null : (
								<Button variant='link' size='xs' type='button' onClick={onOpenLocationSetting}>
									{intl.formatMessage(workbenchMessages.worktreeFormLocationSettings)}
								</Button>
							)}
						</div>
					)}
					<details
						className={styles['options']}
						ref={options}
						open={expanded}
						onToggle={(event) => setExpanded(event.currentTarget.open)}
					>
						<summary className={styles['summary']}>
							<span className={styles['chevron']}>
								<ProductIcon name='chevron-right' size='disclosure' />
							</span>
							{intl.formatMessage(workbenchMessages.worktreeFormOptions)}
							{base === '' && path === '' ? null : (
								<span className={styles['mode']}>
									{intl.formatMessage(workbenchMessages.worktreeFormCustom)}
								</span>
							)}
						</summary>
						<div className={styles['fields']}>
							{field('base', {
								id: baseId,
								input: baseInput,
								label: intl.formatMessage(workbenchMessages.worktreeFormBase),
								placeholder: intl.formatMessage(workbenchMessages.worktreeFormBaseDefault),
								setValue: setBase,
								value: base,
							})}
							{field('path', {
								id: pathId,
								input: pathInput,
								label: intl.formatMessage(workbenchMessages.worktreeFormPath),
								placeholder: intl.formatMessage(workbenchMessages.worktreeFormPathDefault),
								setValue: setPath,
								value: path,
							})}
						</div>
					</details>
				</ResourceDialogForm>
				<ResourceDialogFooter
					cancelLabel={intl.formatMessage(workbenchMessages.resourceCancel)}
					formId={formId}
					onCancel={onCancel}
					submitDisabled={false}
					submitLabel={intl.formatMessage(workbenchMessages.resourceCreate)}
				/>
			</DialogContent>
		</Dialog>
	);
}
