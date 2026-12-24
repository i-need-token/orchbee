import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
	InputGroupButton,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { PanelWebProfile } from '../../../workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchBrowserProfile } from '../../../../types/workbench-web-contents';
import type {
	WorkbenchWebPageLogins,
	WorkbenchWebPageProfileRefusal,
	WorkbenchWebPageProfileUser,
	WorkbenchWebPageProfiles,
} from '../../../../types/workbench-web-pages';
import { browserProfileNameProblem } from '../../../../web-pages/browserProfileNameProblem';
import { webPageProfileName } from '../../../../web-pages/webPageProfileName';
import type { WebPageMenuLeaving } from '../web-page-address-bar/WebPageAddressBar';
import styles from './WebPageProfileMenu.module.css';

/** The mark a named profile's row shows at its end, whose press opens its Delete question. */
const DELETE_MARK = '[data-profile-delete]';

function onDeleteMark(target: EventTarget | null | undefined): boolean {
	return target instanceof Element && target.closest(DELETE_MARK) !== null;
}

interface WebPageProfileMenuProps {
	readonly contentId: string;
	/** How the menu leaves the keyboard, as every menu of the address bar does. */
	readonly leaving: WebPageMenuLeaving;
	readonly onOpenChange: (open: boolean) => void;
	/** Whether the menu is open, from its button or from the Profile row of the page's `⋯`. */
	readonly open: boolean;
	readonly profile: PanelWebProfile;
	readonly profiles: WorkbenchWebPageProfiles;
}

/**
 * A page's Profile button at the end of its address field and the menu it opens. The button is a
 * person, followed by the profile's name unless it is the Default one. The menu checks the profile the
 * page uses among Default and the Session's named profiles; choosing another opens the page's address
 * again with it, asking nothing. New Temporary Profile gives the page a new blank one; New Profile…
 * becomes a field in place, where Enter adds the profile and gives the page it, a refused name saying
 * why beneath, and Escape leaves the field. A named profile's row shows Delete at its end while
 * hovered; Delete, a right-click or → asks in a menu of its own whether to delete it, or, while pages
 * use it, names them instead. A profile whose deletion has not finished says so, takes no page, and
 * offers to try again. Where the window keeps sign-ins, the last row clears those of the page's own
 * profile, Default or a named one, after asking.
 */
export function WebPageProfileMenu({
	contentId,
	leaving,
	onOpenChange,
	open,
	profile,
	profiles,
}: WebPageProfileMenuProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { catalog, clearSignIns } = profiles;
	const named = React.useSyncExternalStore(
		catalog.subscribe,
		catalog.getSnapshot,
		catalog.getSnapshot,
	);
	// The row whose Delete question is open, by its profile, and whether New Profile… is a field.
	const [question, setQuestion] = React.useState<string | null>(null);
	const [naming, setNaming] = React.useState(false);
	const newProfileRow = React.useRef<HTMLDivElement>(null);
	const defaultName = intl.formatMessage(webPageMessages.profileDefault);
	const shownName = webPageProfileName(profile, intl);
	const signIns = clearSignIns === undefined ? null : signInsOf(profile, defaultName);
	// A named profile the catalog has not named yet goes by the button's name alone meanwhile.
	let label = intl.formatMessage(webPageMessages.profileMenu);
	if (shownName !== null) label = intl.formatMessage(webPageMessages.profile, { name: shownName });
	else if (profile.kind === 'default') {
		label = intl.formatMessage(webPageMessages.profile, { name: defaultName });
	}
	const setOpen = (next: boolean): void => {
		// Each opening starts with no question open and New Profile… a row.
		if (!next) {
			setQuestion(null);
			setNaming(false);
		}
		onOpenChange(next);
	};
	const close = (): void => setOpen(false);
	const check = (current: boolean): React.ReactNode => (
		<span className={styles['check']}>
			{current ? <ProductIcon name='check' size='menu-leading' /> : null}
		</span>
	);
	return (
		<DropdownMenu open={open} onOpenChange={(next) => setOpen(next)}>
			<Tooltip>
				<DropdownMenuTrigger
					render={
						<TooltipTrigger
							render={
								<InputGroupButton
									aria-label={label}
									className={styles['button']}
									size='xs'
									onPointerDown={leaving.onPointerDown}
								/>
							}
						/>
					}
				>
					<ProductIcon name='account' />
					{shownName === null ? null : <span className={styles['name']}>{shownName}</span>}
				</DropdownMenuTrigger>
				{/* Above the bar, since what covers the page makes it a still. */}
				<TooltipContent side='top'>{label}</TooltipContent>
			</Tooltip>
			<DropdownMenuContent
				align='end'
				aria-label={intl.formatMessage(webPageMessages.profileMenu)}
				finalFocus={leaving.finalFocus}
			>
				<DropdownMenuItem
					aria-current={profile.kind === 'default' || undefined}
					onClick={() => profiles.choose(contentId, { kind: 'default' }, 'menu')}
				>
					{check(profile.kind === 'default')}
					<span className={styles['label']}>{defaultName}</span>
				</DropdownMenuItem>
				{named.map((each) => (
					<ProfileRow
						key={each.profileId}
						current={profile.kind === 'named' && profile.profileId === each.profileId}
						menuOpen={open}
						profile={each}
						questionOpen={question === each.profileId}
						users={() => profiles.users(each.profileId)}
						onChoose={() => {
							profiles.choose(contentId, { kind: 'named', profileId: each.profileId }, 'menu');
							close();
						}}
						onQuestionChange={(shown) => {
							if (shown) setQuestion(each.profileId);
							else setQuestion((before) => (before === each.profileId ? null : before));
						}}
						onRemove={() => profiles.remove(each.profileId, 'menu')}
					/>
				))}
				<DropdownMenuSeparator />
				<DropdownMenuItem onClick={() => profiles.choose(contentId, { kind: 'temporary' }, 'menu')}>
					<ProductIcon name='eye-closed' size='menu-leading' />
					{intl.formatMessage(webPageMessages.profileNewTemporary)}
				</DropdownMenuItem>
				{naming ? (
					<ProfileNameField
						catalog={named}
						onCancel={() => {
							setNaming(false);
							// Back on its row once the row is back.
							requestAnimationFrame(() => newProfileRow.current?.focus());
						}}
						onSubmit={(name) =>
							profiles.create(contentId, name, 'menu').then((refused) => {
								if (refused === null) close();
								return refused;
							})
						}
					/>
				) : (
					<DropdownMenuItem
						closeOnClick={false}
						ref={newProfileRow}
						onClick={() => setNaming(true)}
					>
						<ProductIcon name='add' size='menu-leading' />
						{intl.formatMessage(webPageMessages.profileNew)}
					</DropdownMenuItem>
				)}
				{signIns === null ? null : (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuItem onClick={() => clearSignIns?.(signIns.logins, 'menu')}>
							<ProductIcon name='clear-all' size='menu-leading' />
							{intl.formatMessage(webPageMessages.profileClear, { name: signIns.name })}
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/**
 * The page's profile as a clear of its sign-ins names it; null for Temporary, which keeps none, and
 * for a named profile the catalog has not named yet.
 */
function signInsOf(
	profile: PanelWebProfile,
	defaultName: string,
): { readonly logins: WorkbenchWebPageLogins; readonly name: string } | null {
	switch (profile.kind) {
		case 'default':
			return { logins: { kind: 'default' }, name: defaultName };
		case 'named':
			return profile.name === ''
				? null
				: { logins: { kind: 'named', profileId: profile.profileId }, name: profile.name };
		case 'temporary':
			return null;
	}
}

interface ProfileRowProps {
	readonly current: boolean;
	/** Whether the menu stays open: a question that closes alone gives its row the keyboard back. */
	readonly menuOpen: boolean;
	readonly onChoose: () => void;
	readonly onQuestionChange: (open: boolean) => void;
	readonly onRemove: () => void;
	readonly profile: WorkbenchBrowserProfile;
	readonly questionOpen: boolean;
	/** The pages that use the profile, read while its question is open. */
	readonly users: () => readonly WorkbenchWebPageProfileUser[];
}

/**
 * A named profile's row, as a Session's row in the Session switcher: its press, Enter or Space gives
 * the page the profile, and its Delete, a right-click or → opens the question beside it, which ← and
 * Escape close. A profile being deleted takes no page, so any press opens its question.
 */
function ProfileRow({
	current,
	menuOpen,
	onChoose,
	onQuestionChange,
	onRemove,
	profile,
	questionOpen,
	users,
}: ProfileRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const textId = React.useId();
	const listId = React.useId();
	const { deleting, name } = profile;
	const using = questionOpen && !deleting ? users() : [];
	let text: string;
	if (deleting) text = intl.formatMessage(webPageMessages.profileDeletingDetail, { name });
	else if (using.length > 0) {
		text = intl.formatMessage(webPageMessages.profileDeleteInUse, { count: using.length, name });
	} else text = intl.formatMessage(webPageMessages.profileDeleteQuestion, { name });
	return (
		<DropdownMenuSub
			open={questionOpen}
			onOpenChange={(next, details) => {
				if (!next) onQuestionChange(false);
				else if (
					deleting ||
					details.reason === 'list-navigation' ||
					onDeleteMark(details.event?.target)
				)
					onQuestionChange(true);
			}}
		>
			<DropdownMenuSubTrigger
				aria-current={current || undefined}
				className={styles['row']}
				disclosure={false}
				openOnHover={false}
				onClick={(event) => {
					if (!deleting && !onDeleteMark(event.target)) onChoose();
				}}
				onContextMenu={(event) => {
					event.preventDefault();
					onQuestionChange(true);
				}}
			>
				<span className={styles['check']}>
					{current ? <ProductIcon name='check' size='menu-leading' /> : null}
				</span>
				<span className={styles['label']}>{name}</span>
				{deleting ? (
					<span className={styles['state']}>
						{intl.formatMessage(webPageMessages.profileDeleting)}
					</span>
				) : (
					<span aria-hidden='true' className={styles['delete']} data-profile-delete=''>
						{intl.formatMessage(webPageMessages.profileDelete)}
					</span>
				)}
			</DropdownMenuSubTrigger>
			{/* The pages in the way are no rows to move to, so the question's description reads them. */}
			<DropdownMenuSubContent
				aria-describedby={using.length > 0 ? listId : undefined}
				aria-labelledby={textId}
				finalFocus={() => menuOpen}
			>
				<p className={styles['text']} id={textId}>
					{text}
				</p>
				{using.length > 0 ? (
					<ul className={styles['users']} id={listId}>
						{using.map((user) => (
							<li key={user.contentId} className={styles['user']}>
								<span className={styles['userTitle']}>{user.title}</span>
								<span className={styles['userWorkspace']}>{user.workspace}</span>
							</li>
						))}
					</ul>
				) : (
					<DropdownMenuItem variant={deleting ? 'default' : 'destructive'} onClick={onRemove}>
						<ProductIcon name={deleting ? 'refresh' : 'trash'} size='menu-leading' />
						{intl.formatMessage(
							deleting
								? webPageMessages.profileDeletingRetry
								: webPageMessages.profileDeleteConfirm,
						)}
					</DropdownMenuItem>
				)}
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	);
}

interface ProfileNameFieldProps {
	/** The Session's named profiles, whose names a new one cannot take. */
	readonly catalog: readonly WorkbenchBrowserProfile[];
	readonly onCancel: () => void;
	/** Adds a profile under `name`: null once added, else what refused it. */
	readonly onSubmit: (name: string) => Promise<WorkbenchWebPageProfileRefusal | null>;
}

/**
 * New Profile… as a field in its row's place, holding the keyboard as a menu's search field does:
 * Enter adds the profile under the name typed, without the spaces around it, and Escape gives the row
 * back. A refused name says why beneath the field once Enter asked for it, and then follows the name
 * until it is fixed; a refusal of the Session stays until the name changes.
 */
function ProfileNameField({ catalog, onCancel, onSubmit }: ProfileNameFieldProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const field = React.useRef<HTMLInputElement>(null);
	const reasonId = React.useId();
	const [draft, setDraft] = React.useState('');
	const [asked, setAsked] = React.useState(false);
	const [refusal, setRefusal] = React.useState<WorkbenchWebPageProfileRefusal | null>(null);
	const [pending, setPending] = React.useState(false);
	React.useEffect(() => {
		// After the menu has placed its own focus.
		const frame = requestAnimationFrame(() => field.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, []);
	const name = draft.trim();
	const problem = asked ? browserProfileNameProblem(name, catalog) : null;
	let reason: string | null = null;
	if (refusal === 'taken') reason = intl.formatMessage(webPageMessages.profileNameTaken, { name });
	else if (refusal === 'failed') reason = intl.formatMessage(webPageMessages.profileCreateFailed);
	else if (problem?.kind === 'required') {
		reason = intl.formatMessage(webPageMessages.profileNameRequired);
	} else if (problem?.kind === 'reserved') {
		reason = intl.formatMessage(webPageMessages.profileNameReserved, { name });
	} else if (problem?.kind === 'taken') {
		reason = intl.formatMessage(webPageMessages.profileNameTaken, { name });
	} else if (problem?.kind === 'too-long') {
		reason = intl.formatMessage(webPageMessages.profileNameTooLong, { limit: problem.limit });
	} else if (problem?.kind === 'characters') {
		reason = intl.formatMessage(webPageMessages.profileNameCharacters);
	}
	const submit = (): void => {
		setAsked(true);
		if (pending || browserProfileNameProblem(name, catalog) !== null) return;
		setPending(true);
		onSubmit(name).then(
			(refused) => {
				setPending(false);
				setRefusal(refused);
			},
			() => {
				setPending(false);
				setRefusal('failed');
			},
		);
	};
	const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
		if (event.key === 'Tab') return;
		// The menu's own type-ahead, arrows and Escape must not act on what the field is editing.
		event.stopPropagation();
		if (event.nativeEvent.isComposing) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			submit();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			onCancel();
		}
	};
	const label = intl.formatMessage(webPageMessages.profileName);
	return (
		<div className={styles['naming']}>
			<input
				ref={field}
				aria-busy={pending || undefined}
				aria-describedby={reason === null ? undefined : reasonId}
				aria-invalid={reason === null ? undefined : true}
				aria-label={label}
				autoComplete='off'
				className={styles['field']}
				placeholder={label}
				readOnly={pending}
				spellCheck={false}
				value={draft}
				onChange={(event) => {
					setDraft(event.currentTarget.value);
					setRefusal(null);
				}}
				onKeyDown={onKeyDown}
			/>
			{reason === null ? null : (
				<p className={styles['reason']} id={reasonId}>
					{reason}
				</p>
			)}
		</div>
	);
}
