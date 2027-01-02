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
	sameDirectorySpelling,
	WorkbenchDirectoryPathSchema,
	worktreePathExample,
	worktreePathPatternFor,
	type SettingsSnapshot,
} from '@orchbee/workbench-client-protocol';
import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import {
	canChangeWorktreeRepositories,
	findWorktreeRepository,
	isSettingSet,
	readSetting,
	readWorktreePath,
	readWorktreeRepositories,
	WORKTREE_REPOSITORIES_KEY,
	type UserSettingsControl,
} from '../../../user-settings';
import type { WorkbenchWorktreeFormModel } from '../../hooks/useWorkbenchWorktreeForm';
import { branchForm, branchFormLocation, type BranchForm } from '../../model/workbench-branch-form';
import { workbenchWorktreeFailureMessage } from '../../model/workbench-worktree-failure';
import type { WorkbenchProjectFolderAcquisition } from '../../types/workbench-project-folder-acquisition';
import type { WorkbenchRepository } from '../../types/workbench-repositories';
import type {
	WorkbenchWorktreeDefaults,
	WorkbenchWorktreeFormDraft,
	WorkbenchWorktreeSettingId,
} from '../../types/workbench-worktree-form';
import { branchReferenceRefusal } from '../../utils/branchReferenceRefusal';
import { nativePath } from '../../utils/nativePath';
import { ResourceDialogForm } from '../resource-dialog-form/ResourceDialogForm';
import { ResourceDialogFooter } from '../resource-dialog-footer/ResourceDialogFooter';
import { ResourceDialogHeader } from '../resource-dialog-header/ResourceDialogHeader';
import { WorkbenchDialogOption } from '../workbench-dialog-option/WorkbenchDialogOption';
import { AnotherRepository } from './components/another-repository/AnotherRepository';
import { BranchRepositories } from './components/branch-repositories/BranchRepositories';
import styles from './WorkbenchWorktreeFormDialog.module.css';

/**
 * Where a repository's own settings cannot be changed, the form's one link to its defaults opens
 * Settings at the first of these the Session has.
 */
const DEFAULT_SETTINGS: readonly WorkbenchWorktreeSettingId[] = [
	'worktrees.path',
	'worktrees.base',
];
const NOTHING_ENTERED: WorkbenchWorktreeFormDraft = {
	added: [],
	bases: new Map(),
	keepsDefaults: false,
	name: '',
	path: '',
	ticks: new Map(),
};

interface WorkbenchWorktreeFormDialogProps {
	/** Absent where the host offers no folder picker, so a folder's path is typed. */
	readonly folderPicker?: WorkbenchProjectFolderAcquisition | undefined;
	readonly form: WorkbenchWorktreeFormModel;
	/** Opens Settings at one of the form's defaults, or at the page of `repository` in their list. */
	readonly onOpenSetting?:
		| ((settingId: WorkbenchWorktreeSettingId, repository?: string) => void)
		| undefined;
	readonly settings?: UserSettingsControl | undefined;
	readonly visible?: boolean;
}

const noSubscription = () => () => undefined;

/**
 * What a blank base takes: what the Session says, and where an earlier one does not the
 * repository's own base, else the one for every repository. It stays general while a repository may
 * have its own and this window cannot tell.
 */
function defaultBase(
	intl: IntlShape,
	snapshot: SettingsSnapshot | null,
	repository: WorkbenchRepository | undefined,
): string {
	const own = repository?.base ?? findWorktreeRepository(snapshot, repository?.root ?? null)?.base;
	if (own !== undefined) return own;
	if (
		snapshot === null ||
		(isSettingSet(snapshot, WORKTREE_REPOSITORIES_KEY) &&
			(repository === undefined || readWorktreeRepositories(snapshot) === null))
	)
		return intl.formatMessage(workbenchMessages.worktreeFormBaseDefault);
	const base = readSetting(snapshot, 'worktrees.base');
	return base === null
		? 'HEAD'
		: intl.formatMessage(workbenchMessages.worktreeFormBaseNamed, { base });
}

/**
 * What the typed values would change for the repositories from then on: the base of each, and for a
 * worktree that lies alone its location, as the rule the folder follows. A value that is not valid
 * changes nothing.
 */
function newDefaults(
	snapshot: SettingsSnapshot | null,
	{ branch, repositories, shared }: BranchForm,
	{ bases, path }: WorkbenchWorktreeFormDraft,
): readonly WorkbenchWorktreeDefaults[] {
	return repositories.flatMap(
		({ hasBranch, included, repository: { commonDirectory, root }, ticked }) => {
			if (!ticked || included || hasBranch) return [];
			const own = findWorktreeRepository(snapshot, root);
			const presentBase = own?.base ?? readSetting(snapshot, 'worktrees.base') ?? 'HEAD';
			const base = bases.get(commonDirectory) ?? '';
			const baseChanges =
				base !== '' && branchReferenceRefusal(base) === null && base !== presentBase;
			const presentPath = own?.path ?? readWorktreePath(snapshot);
			const presentFolder =
				presentPath === null ? null : worktreePathExample(presentPath, root, null);
			const rule =
				shared || path === '' || !WorkbenchDirectoryPathSchema.safeParse(path).success
					? null
					: worktreePathPatternFor(path, branchReferenceRefusal(branch) === null ? branch : null);
			const pathChanges =
				rule !== null && (presentFolder === null || !sameDirectorySpelling(rule, presentFolder));
			return baseChanges || pathChanges
				? [
						{
							...(baseChanges ? { base } : {}),
							...(pathChanges ? { path: rule } : {}),
							repository: root,
						},
					]
				: [];
		},
	);
}

/** What the line under the name says. */
interface NameLine {
	readonly text: string;
	readonly tone: 'danger' | undefined;
}

/**
 * Asks for the name of a new branch, which its folder and its Workspace take too, and, where several
 * repositories are in reach, for those it is made in. Everything else has a default that shows:
 * what each repository's branch starts at, and where the files go. A name that exists opens as it
 * is. For a Workspace that takes one more repository the name stands, and only the repositories are
 * asked for. Only what the person changed leaves the form, and a box makes the changed defaults the
 * repositories' own, since most people learn that they want one right here.
 */
export function WorkbenchWorktreeFormDialog({
	folderPicker,
	form,
	onOpenSetting,
	settings,
	visible = true,
}: WorkbenchWorktreeFormDialogProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { adds, recalled, refusal, remembered, repositories: reach } = form;
	const formId = useId();
	const nameId = useId();
	const baseId = useId();
	const pathId = useId();
	const repositoriesId = useId();
	const snapshot = useSyncExternalStore(
		settings?.subscribe ?? noSubscription,
		() => settings?.getSnapshot().snapshot ?? null,
		() => null,
	);
	const [draft, setDraft] = useState(form.draft ?? NOTHING_ENTERED);
	/** What the Session refused stands until the person changes something. */
	const [refused, setRefused] = useState(refusal !== undefined);
	const [expanded, setExpanded] = useState(form.draft !== undefined && form.draft.path !== '');
	const [validated, setValidated] = useState<ReadonlySet<string>>(new Set());
	const options = useRef<HTMLDetailsElement>(null);
	// Not `autoFocus`: the menu this opens from returns focus as it closes, after that has run.
	const nameInput = useRef<HTMLInputElement>(null);
	const baseInput = useRef<HTMLInputElement>(null);
	const pathInput = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLUListElement>(null);
	const change = (entered: Partial<WorkbenchWorktreeFormDraft>): void => {
		setDraft((current) => ({ ...current, ...entered }));
		setRefused(false);
	};
	const validate = (field: string): void =>
		setValidated((current) => (current.has(field) ? current : new Set([...current, field])));
	const tick = (commonDirectory: string, ticked: boolean): void =>
		change({ ticks: new Map([...draft.ticks, [commonDirectory, ticked]]) });
	const changeBase = (commonDirectory: string, base: string): void =>
		change({ bases: new Map([...draft.bases, [commonDirectory, base]]) });

	const survey = reach.kind === 'found' ? reach.survey : null;
	const entered = branchForm({
		adds,
		draft: { ...draft, added: [...recalled, ...draft.added] },
		proposed: form.name,
		remembered,
		survey,
	});
	const { branch, exists, opening, repositories, shared } = entered;
	const ticked = repositories.filter((each) => each.ticked);
	const lists = adds !== undefined || repositories.length > 1;
	/** The repository whose base stands in the fold, where the form lists none. */
	const only = lists ? undefined : repositories[0]?.repository;
	const nameRefusal = adds === undefined ? branchReferenceRefusal(branch) : null;
	const typedBase = only === undefined ? '' : (draft.bases.get(only.commonDirectory) ?? '');
	const baseRefusal = branchReferenceRefusal(typedBase);
	const listedBaseRefusal = lists
		? ticked.some(
				({ hasBranch, repository }) =>
					!hasBranch &&
					branchReferenceRefusal(draft.bases.get(repository.commonDirectory) ?? '') !== null,
			)
		: false;
	const pathRefused =
		draft.path !== '' && !WorkbenchDirectoryPathSchema.safeParse(draft.path).success;
	/** Whether something is made, for which a base and a location can be chosen. */
	const makes = opening === null || opening.kind === 'create';

	const general = readWorktreePath(snapshot);
	const ruled = branchFormLocation(
		entered,
		nameRefusal === null ? branch : null,
		survey?.groupName ?? null,
		{ general, own: (root) => findWorktreeRepository(snapshot, root)?.path },
	);
	const rule = ruled === null ? null : nativePath(ruled);
	const location = draft.path !== '' && !pathRefused && makes ? draft.path : rule;
	// The Session's rule gives these repositories no folder, so creating without a path would fail.
	const unplaceable = location === null && general !== null && ticked.length > 0;
	const baseOf = (repository: WorkbenchRepository | undefined): string =>
		defaultBase(intl, snapshot, repository);
	const startsFrom = typedBase !== '' && baseRefusal === null ? typedBase : baseOf(only);
	const showsBase = !lists && !exists;
	let summary = location ?? '';
	if (showsBase) {
		summary =
			location === null
				? startsFrom
				: intl.formatMessage(workbenchMessages.worktreeFormSummary, { base: startsFrom, location });
	}

	const changesRepositories = canChangeWorktreeRepositories(snapshot);
	const defaults = newDefaults(snapshot, entered, draft);
	const keeps = draft.keepsDefaults && defaults.length > 0;
	const keepOption = (label: string, description?: string): ReactNode => (
		<WorkbenchDialogOption
			checked={keeps}
			description={description}
			disabled={defaults.length === 0}
			label={label}
			onCheckedChange={(keepsDefaults) => change({ keepsDefaults })}
		/>
	);

	const say = (text: string, tone?: 'danger'): NameLine => ({ text, tone });
	const nameLine = (): NameLine => {
		if (validated.has('name') && nameRefusal !== null) {
			return say(
				intl.formatMessage(
					nameRefusal === 'too-long'
						? workbenchMessages.worktreeFormTooLong
						: workbenchMessages.worktreeFormBranchInvalid,
				),
				'danger',
			);
		}
		if (reach.kind === 'failed') {
			return say(
				intl.formatMessage(
					reach.reason === 'not-repository'
						? workbenchMessages.worktreeNotRepository
						: workbenchMessages.worktreeListingUnavailable,
				),
				'danger',
			);
		}
		if (reach.kind === 'reading') {
			return say(intl.formatMessage(workbenchMessages.worktreeReading));
		}
		if (entered.elsewhere !== null) {
			return say(
				intl.formatMessage(workbenchMessages.worktreeBranchCheckedOut, {
					branch,
					path: entered.elsewhere,
				}),
				adds === undefined ? undefined : 'danger',
			);
		}
		if (exists && adds === undefined) {
			return say(intl.formatMessage(workbenchMessages.worktreeFormBranchExists));
		}
		return say(
			draft.name.trim() === '' || draft.name === branch
				? intl.formatMessage(workbenchMessages.worktreeFormNameHelp)
				: intl.formatMessage(workbenchMessages.worktreeFormNameTakes, { branch }),
		);
	};
	const line = nameLine();
	const sessionRefusal =
		refused && refusal !== undefined
			? workbenchWorktreeFailureMessage(
					{
						branch,
						kind: 'create',
						repositories: [],
						together: shared,
						workspaceId: '',
					},
					refusal,
				)
			: null;

	const defaultsSetting = DEFAULT_SETTINGS.find(
		(settingId) => snapshot !== null && Object.hasOwn(snapshot.values, settingId),
	);
	const ownPage = changesRepositories ? (only?.root ?? null) : null;
	const defaultsLink =
		onOpenSetting === undefined || (ownPage === null && defaultsSetting === undefined) ? null : (
			<div className={styles['defaults']}>
				<Button
					variant='link'
					size='xs'
					type='button'
					onClick={() => {
						if (ownPage !== null) onOpenSetting('worktrees.repositories', ownPage);
						else if (defaultsSetting !== undefined) onOpenSetting(defaultsSetting);
					}}
				>
					{intl.formatMessage(
						ownPage === null
							? workbenchMessages.worktreeFormSettings
							: workbenchMessages.worktreeFormRepositorySettings,
					)}
				</Button>
			</div>
		);

	const place = shared
		? (form.project ?? survey?.groupName ?? null)
		: (ticked[0]?.repository.name ?? null);
	const title = (): string => {
		if (adds !== undefined) {
			return intl.formatMessage(workbenchMessages.worktreeFormAddTitle, { name: adds.workspace });
		}
		return place === null
			? intl.formatMessage(workbenchMessages.worktreeFormTitleUnplaced)
			: intl.formatMessage(workbenchMessages.worktreeFormTitle, { place });
	};
	const submitLabel = (): string => {
		if (adds !== undefined) return intl.formatMessage(workbenchMessages.worktreeFormAdd);
		return intl.formatMessage(
			exists || entered.elsewhere !== null
				? workbenchMessages.worktreeFormOpen
				: workbenchMessages.resourceCreate,
		);
	};
	const submit = (): void => {
		if (opening === null) return;
		const needsPath = makes && pathRefused;
		const needsBase = showsBase && baseRefusal !== null;
		if (nameRefusal === null && !needsBase && !listedBaseRefusal && !needsPath) {
			const offered = repositories.length > 1;
			form.onSubmit(
				{ defaults: keeps ? defaults : [], draft, opening },
				offered
					? ticked.map(({ repository: { commonDirectory, root } }) => ({ commonDirectory, root }))
					: [],
			);
			return;
		}
		setValidated(new Set(['base', 'name', 'path']));
		if (nameRefusal !== null) {
			nameInput.current?.focus();
			return;
		}
		if (listedBaseRefusal) {
			list.current?.querySelector<HTMLInputElement>('[aria-invalid]')?.focus();
			return;
		}
		if (options.current !== null) options.current.open = true;
		(needsBase ? baseInput : pathInput).current?.focus();
	};
	const firstChoice = (): HTMLElement | null =>
		list.current?.querySelector<HTMLElement>('[role="checkbox"]:not([data-disabled])') ??
		list.current?.parentElement?.querySelector('button') ??
		null;
	const takeFound = (found: readonly WorkbenchRepository[]): void => {
		const known = new Set(repositories.map(({ repository }) => repository.commonDirectory));
		const added = found.filter(({ commonDirectory }) => !known.has(commonDirectory));
		change({
			added: [...draft.added, ...added.map((each) => ({ ...each, stoodIn: false }))],
			// Of a folder that holds several, the person says which.
			ticks:
				found.length === 1
					? new Map([...draft.ticks, ...found.map((each) => [each.commonDirectory, true] as const)])
					: draft.ticks,
		});
	};

	const baseField = (
		<Field data-invalid={(validated.has('base') && baseRefusal !== null) || undefined}>
			<FieldLabel htmlFor={baseId}>
				{intl.formatMessage(workbenchMessages.worktreeFormBase)}
			</FieldLabel>
			<Input
				aria-describedby={`${baseId}-error`}
				aria-invalid={(validated.has('base') && baseRefusal !== null) || undefined}
				autoCapitalize='off'
				autoComplete='off'
				autoCorrect='off'
				data-code-like='true'
				disabled={only === undefined}
				id={baseId}
				placeholder={baseOf(only)}
				ref={baseInput}
				spellCheck={false}
				value={typedBase}
				onBlur={() => validate('base')}
				onChange={(event) => {
					if (only !== undefined) changeBase(only.commonDirectory, event.currentTarget.value);
				}}
			/>
			{validated.has('base') && baseRefusal !== null ? (
				<p className={styles['error']} id={`${baseId}-error`} role='alert'>
					{intl.formatMessage(
						baseRefusal === 'too-long'
							? workbenchMessages.worktreeFormTooLong
							: workbenchMessages.worktreeFormBaseInvalid,
					)}
				</p>
			) : null}
		</Field>
	);
	const pathField = (
		<Field data-invalid={(validated.has('path') && pathRefused) || undefined}>
			<FieldLabel htmlFor={pathId}>
				{intl.formatMessage(workbenchMessages.worktreeFormPath)}
			</FieldLabel>
			<Input
				aria-describedby={`${pathId}-error`}
				aria-invalid={(validated.has('path') && pathRefused) || undefined}
				autoCapitalize='off'
				autoComplete='off'
				autoCorrect='off'
				data-code-like='true'
				disabled={!makes}
				id={pathId}
				placeholder={rule ?? intl.formatMessage(workbenchMessages.worktreeFormPathDefault)}
				ref={pathInput}
				spellCheck={false}
				value={makes ? draft.path : ''}
				onBlur={() => validate('path')}
				onChange={(event) => change({ path: event.currentTarget.value })}
			/>
			{validated.has('path') && pathRefused ? (
				<p className={styles['error']} id={`${pathId}-error`} role='alert'>
					{intl.formatMessage(workbenchMessages.worktreeFormPathInvalid)}
				</p>
			) : null}
		</Field>
	);
	const keptPath = defaults[0]?.path;

	// Leave the draft mounted while Settings owns focus.
	if (!visible) return null;
	return (
		<Dialog
			disablePointerDismissal
			onOpenChange={(open, details) => {
				if (open) return;
				// An Escape that a field of the form took, or the one that closes Settings, which shows
				// this form again before it reaches the document.
				if (details.reason === 'escape-key' && details.event.defaultPrevented) {
					details.cancel();
					return;
				}
				form.onCancel();
			}}
			open
		>
			<DialogContent
				className={styles['surface']}
				closeLabel={intl.formatMessage(workbenchMessages.resourceClose)}
				data-slot='workbench-worktree-form-dialog'
				finalFocus={form.finalFocus}
				initialFocus={adds === undefined ? nameInput : firstChoice}
			>
				<ResourceDialogHeader title={title()} />
				<ResourceDialogForm id={formId} onSubmit={submit} submitDisabled={opening === null}>
					{adds === undefined ? (
						<Field data-invalid={(validated.has('name') && nameRefusal !== null) || undefined}>
							<FieldLabel htmlFor={nameId}>
								{intl.formatMessage(workbenchMessages.worktreeFormName)}
							</FieldLabel>
							<Input
								aria-describedby={`${nameId}-line`}
								aria-invalid={(validated.has('name') && nameRefusal !== null) || undefined}
								autoCapitalize='off'
								autoComplete='off'
								autoCorrect='off'
								data-code-like='true'
								id={nameId}
								placeholder={entered.proposal}
								ref={nameInput}
								spellCheck={false}
								value={draft.name}
								onBlur={() => validate('name')}
								onChange={(event) => change({ name: event.currentTarget.value })}
							/>
							<FieldDescription
								aria-live='polite'
								className={styles['line']}
								data-tone={line.tone}
								id={`${nameId}-line`}
							>
								{line.text}
							</FieldDescription>
						</Field>
					) : null}
					{lists ? (
						<div aria-labelledby={repositoriesId} className={styles['repositories']} role='group'>
							<span className={styles['label']} id={repositoriesId}>
								{intl.formatMessage(workbenchMessages.worktreeFormRepositories)}
							</span>
							<BranchRepositories
								bases={draft.bases}
								defaultBase={baseOf}
								ref={list}
								repositories={repositories}
								onBaseChange={changeBase}
								onTick={tick}
							/>
							<AnotherRepository
								folderPicker={folderPicker}
								repositoriesIn={form.repositoriesIn}
								onFound={takeFound}
							/>
							{adds !== undefined && entered.elsewhere !== null ? (
								<p className={styles['error']} role='alert'>
									{line.text}
								</p>
							) : null}
							{changesRepositories && defaults.length > 0
								? keepOption(intl.formatMessage(workbenchMessages.worktreeFormKeepTogether))
								: null}
						</div>
					) : null}
					{!lists && survey?.together === true ? (
						<AnotherRepository
							folderPicker={folderPicker}
							repositoriesIn={form.repositoriesIn}
							onFound={takeFound}
						/>
					) : null}
					{sessionRefusal === null ? null : (
						<p className={styles['error']} role='alert'>
							{intl.formatMessage(sessionRefusal.descriptor, sessionRefusal.values)}
						</p>
					)}
					{unplaceable ? (
						<div className={styles['location']}>
							<p className={styles['error']}>
								{intl.formatMessage(workbenchMessages.worktreeFormLocationUnavailable)}
							</p>
							{defaultsLink}
						</div>
					) : null}
					{adds === undefined ? (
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
								{intl.formatMessage(
									lists
										? workbenchMessages.worktreeFormPath
										: workbenchMessages.worktreeFormOptions,
								)}
								{expanded ? null : <span className={styles['preview']}>{summary}</span>}
							</summary>
							<div className={styles['fields']}>
								{showsBase ? baseField : null}
								{pathField}
								{changesRepositories && !lists
									? keepOption(
											intl.formatMessage(workbenchMessages.worktreeFormKeep),
											keptPath === undefined
												? undefined
												: intl.formatMessage(workbenchMessages.worktreeFormKeepLocation, {
														location: keptPath,
													}),
										)
									: null}
								{unplaceable ? null : defaultsLink}
							</div>
						</details>
					) : null}
				</ResourceDialogForm>
				<ResourceDialogFooter
					cancelLabel={intl.formatMessage(workbenchMessages.resourceCancel)}
					formId={formId}
					onCancel={form.onCancel}
					submitDisabled={opening === null}
					submitLabel={submitLabel()}
				/>
			</DialogContent>
		</Dialog>
	);
}
