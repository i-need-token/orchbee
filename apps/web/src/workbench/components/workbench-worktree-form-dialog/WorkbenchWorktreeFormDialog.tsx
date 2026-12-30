import { useOrchbeeIntl, workbenchMessages, type IntlShape } from '@orchbee/i18n';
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
	type SettingsSnapshot,
} from '@orchbee/workbench-client-protocol';
import {
	useId,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode,
	type RefObject,
} from 'react';

import {
	findWorktreeRepository,
	isSettingSet,
	readSetting,
	readWorktreePath,
	readWorktreeRepositories,
	WORKTREE_REPOSITORIES_KEY,
	type UserSettingsControl,
} from '../../../user-settings';
import type {
	WorkbenchWorktreeFormAnswer,
	WorkbenchWorktreeSettingId,
} from '../../types/workbench-worktree-form';
import { ResourceDialogForm } from '../resource-dialog-form/ResourceDialogForm';
import { ResourceDialogFooter } from '../resource-dialog-footer/ResourceDialogFooter';
import { ResourceDialogHeader } from '../resource-dialog-header/ResourceDialogHeader';
import styles from './WorkbenchWorktreeFormDialog.module.css';

const MAXIMUM_REFERENCE_BYTES = 1024;
const utf8 = new TextEncoder();
/** The form's one link to its defaults opens Settings at the first of these the Session has. */
const DEFAULT_SETTINGS: readonly WorkbenchWorktreeSettingId[] = [
	'worktrees.path',
	'worktrees.base',
];

type FieldName = 'base' | 'branch' | 'path';
type Refusal = 'invalid' | 'too-long';

interface WorkbenchWorktreeFormDialogProps {
	/** The Branch field's starting text: blank, or the branch Start Agent proposes. */
	readonly branch: string;
	readonly finalFocus?: (() => HTMLElement | null) | undefined;
	/** Cancel, Escape, the close button and the backdrop. */
	readonly onCancel: () => void;
	/** Opens Settings at one of the form's defaults. */
	readonly onOpenSetting?: ((settingId: WorkbenchWorktreeSettingId) => void) | undefined;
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

/** Whether a repository may have settings of its own that this window cannot tell apart yet. */
function mayHaveOwnSettings(
	snapshot: SettingsSnapshot,
	repositoryRoot: string | null,
	own: 'base' | 'path',
): boolean {
	const repositories = readWorktreeRepositories(snapshot);
	// An earlier Server names no repository, and knows no location of their own either.
	if (repositories === null)
		return own === 'base' && isSettingSet(snapshot, WORKTREE_REPOSITORIES_KEY);
	return repositoryRoot === null && repositories.some((entry) => entry[own] !== undefined);
}

/**
 * What a blank Base takes: the repository's own base, which a create there needs, else the one for
 * every repository. The placeholder stays general until this window can tell which.
 */
function defaultBase(
	intl: IntlShape,
	snapshot: SettingsSnapshot | null,
	repositoryRoot: string | null,
): string {
	if (snapshot === null || mayHaveOwnSettings(snapshot, repositoryRoot, 'base'))
		return intl.formatMessage(workbenchMessages.worktreeFormBaseDefault);
	const own =
		repositoryRoot === null ? undefined : findWorktreeRepository(snapshot, repositoryRoot)?.base;
	if (own !== undefined) return own;
	const base = readSetting(snapshot, 'worktrees.base');
	return base === null
		? 'HEAD'
		: intl.formatMessage(workbenchMessages.worktreeFormBaseNamed, { base });
}

/**
 * Defaults come from the Session at creation time. Only explicit overrides leave the form. Closed,
 * Base and location sums up where the checkout starts and goes as the person types: what they
 * entered, or the default base and the folder the location rule, the repository's own or
 * `worktrees.path`, gives this repository and branch.
 * Open, the fields show the same defaults as placeholders.
 */
export function WorkbenchWorktreeFormDialog({
	branch: initialBranch,
	finalFocus,
	onCancel,
	onOpenSetting,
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
	const own =
		repositoryRoot === null ? undefined : findWorktreeRepository(snapshot, repositoryRoot);
	const everyPattern = readWorktreePath(snapshot);
	const pattern = everyPattern === null ? null : (own?.path ?? everyPattern);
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
	// The folder the rule gives this repository and branch, or the rule until Git names the
	// repository, unless that repository may have a rule of its own.
	let ruleLocation: string | null = null;
	if (pattern !== null && snapshot !== null && repositoryRoot === null)
		ruleLocation = mayHaveOwnSettings(snapshot, null, 'path') ? null : pattern;
	else if (pattern !== null && repositoryRoot !== null) {
		const named = branch !== '' && errors.branch === null;
		ruleLocation = worktreePathExample(pattern, repositoryRoot, named ? branch : null);
	}
	const location = path !== '' && errors.path === null ? path : ruleLocation;
	// The Session's rule gives this repository no folder, so creating without a path would fail.
	const unplaceable = location === null && pattern !== null && repositoryRoot !== null;
	const startsFromDefault = defaultBase(intl, snapshot, repositoryRoot);
	const startsFrom = base !== '' && errors.base === null ? base : startsFromDefault;
	const summary =
		location === null
			? startsFrom
			: intl.formatMessage(workbenchMessages.worktreeFormSummary, { base: startsFrom, location });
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

	const defaultsSetting = DEFAULT_SETTINGS.find(
		(settingId) => snapshot !== null && Object.hasOwn(snapshot.values, settingId),
	);
	const defaultsLink =
		onOpenSetting === undefined || defaultsSetting === undefined ? null : (
			<div>
				<Button
					variant='link'
					size='xs'
					type='button'
					onClick={() => onOpenSetting(defaultsSetting)}
				>
					{intl.formatMessage(workbenchMessages.worktreeFormSettings)}
				</Button>
			</div>
		);

	// Leave the draft mounted while Settings owns focus.
	if (!visible) return null;
	return (
		<Dialog
			disablePointerDismissal
			onOpenChange={(open, details) => {
				if (open) return;
				// The Escape that closes Settings shows this form again before it reaches the document.
				if (details.reason === 'escape-key' && details.event.defaultPrevented) {
					details.cancel();
					return;
				}
				onCancel();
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
					{unplaceable ? (
						<div className={styles['location']}>
							<p className={styles['error']}>
								{intl.formatMessage(workbenchMessages.worktreeFormLocationUnavailable)}
							</p>
							{defaultsLink}
						</div>
					) : null}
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
							{expanded ? null : <span className={styles['preview']}>{summary}</span>}
						</summary>
						<div className={styles['fields']}>
							{field('base', {
								id: baseId,
								input: baseInput,
								label: intl.formatMessage(workbenchMessages.worktreeFormBase),
								placeholder: startsFromDefault,
								setValue: setBase,
								value: base,
							})}
							{field('path', {
								id: pathId,
								input: pathInput,
								label: intl.formatMessage(workbenchMessages.worktreeFormPath),
								placeholder:
									ruleLocation ?? intl.formatMessage(workbenchMessages.worktreeFormPathDefault),
								setValue: setPath,
								value: path,
							})}
							{unplaceable ? null : defaultsLink}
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
