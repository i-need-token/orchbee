import {
	keyboardShortcutMessages,
	terminalSettingsMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	ViewProgress,
} from '@orchbee/ui/components';
import * as React from 'react';

import { marksNewVersion } from '../client-update-progress';
import {
	type KeyboardShortcutSettingsController,
	useKeyboardShortcutSettings,
} from '../keyboard-shortcuts';
import type { TerminalDefaultSettingsControl } from '../terminal-default-settings-control';
import { AboutSettings } from './components/about-settings/AboutSettings';
import { AgentSettings } from './components/agent-settings/AgentSettings';
import { AppearanceSettings } from './components/appearance-settings/AppearanceSettings';
import { ConfigFileRow } from './components/config-file-row/ConfigFileRow';
import { FileBarSettings } from './components/file-bar-settings/FileBarSettings';
import { GeneralSettings } from './components/general-settings/GeneralSettings';
import { KeyboardShortcutSettings } from './components/keyboard-shortcut-settings/KeyboardShortcutSettings';
import { MachineSettings } from './components/machine-settings/MachineSettings';
import { NotificationPermissionBanner } from './components/notification-permission-banner/NotificationPermissionBanner';
import { NotificationSettings } from './components/notification-settings/NotificationSettings';
import { SettingsBanner } from './components/settings-banner/SettingsBanner';
import { SettingsFileStatus } from './components/settings-file-status/SettingsFileStatus';
import { TerminalBehaviorSettings } from './components/terminal-behavior-settings/TerminalBehaviorSettings';
import { ThemeSettings } from './components/theme-settings/ThemeSettings';
import { WorktreeSettings } from './components/worktree-settings/WorktreeSettings';
import { TERMINAL_SETTINGS_CATEGORIES } from './constants/terminal-settings-categories';
import { SettingsSurfaceSlotsContext } from './contexts/settings-surface-slots';
import { useUserSettings } from './hooks/useUserSettings';
import { useTerminalSettingsSurface } from './hooks/useTerminalSettingsSurface';
import type {
	SettingsReleaseNotesPage,
	TerminalSettingsCategory,
	TerminalSettingsSurfaceProps,
} from './types/terminal-settings-surface';
import styles from './TerminalSettingsSurface.module.css';

export type { TerminalSettingsSurfaceProps } from './types/terminal-settings-surface';

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * Settings as a large dialog over the workspace: a navigation column and the chosen category's
 * cards. The close button, Escape, and a press outside it return to where the user was, and every
 * change applies at once.
 */
export function TerminalSettingsSurface(props: TerminalSettingsSurfaceProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const page = useTerminalSettingsSurface(props);
	const userSettings = props.controller.userSettings;
	const { snapshot, pending } = useUserSettings(userSettings);
	const filePath = snapshot?.filePath ?? null;
	const updateOffer = props.about?.offer;
	const readNewVersion = (): boolean => marksNewVersion(updateOffer);
	const newVersionInAbout = React.useSyncExternalStore(
		updateOffer?.subscribe ?? subscribeToNothing,
		readNewVersion,
		readNewVersion,
	);
	if (!page.open) return null;
	const searchLabel = intl.formatMessage(terminalSettingsMessages.searchPlaceholder);
	const currentCategory = TERMINAL_SETTINGS_CATEGORIES.find(
		(definition) => definition.id === page.category,
	);
	const banner = (id: string): BannerVisibility => ({
		onDismiss: () => page.dismissBanner(id),
		visible: !page.searching && !page.isBannerDismissed(id),
	});

	const title = intl.formatMessage(terminalSettingsMessages.title);
	const closeLabel = intl.formatMessage(terminalSettingsMessages.close);
	// A machine newer than this computer asks for this computer's update, which About owns: it opens
	// there and checks, unless an update already waits there for the person to take.
	const about = props.about;
	const updateThisComputer =
		about === undefined
			? undefined
			: (): void => {
					page.onCategorySelect('about');
					// Terminals left on an older Host are no update waiting to be taken.
					const offered = about.offer?.getSnapshot() ?? null;
					if (offered === null || offered.kind === 'terminals-left') about.check?.start();
				};

	return (
		<div
			className={styles['backdrop']}
			onKeyDown={page.onSurfaceKeyDown}
			onMouseDown={(event) => {
				// The keys stay in Settings where a press on the backdrop leaves it open.
				if (event.target === event.currentTarget) event.preventDefault();
			}}
			onPointerDown={(event) => {
				// A press on the backdrop itself, not one that started inside the dialog, closes it as
				// the close button does, so the field in use commits first; values that wait to be
				// saved keep it open.
				if (event.target !== event.currentTarget || event.button !== 0) return;
				if (page.holdsDraft()) return;
				const { activeElement } = event.currentTarget.ownerDocument;
				if (activeElement instanceof HTMLElement) activeElement.blur();
				props.onRequestClose();
			}}
		>
			<div aria-hidden='true' className={styles['windowDragRegion']} />
			<div
				aria-label={title}
				aria-modal='true'
				className={styles['root']}
				data-slot='terminal-settings-surface'
				role='dialog'
				// A press on an empty part of it keeps the keys here, where Escape is heard.
				tabIndex={-1}
			>
				<SettingsSurfaceSlotsContext.Provider value={page.slots}>
					{pending ? (
						<ViewProgress label={intl.formatMessage(terminalSettingsMessages.pageUpdating)} />
					) : null}
					<nav aria-label={title} className={styles['sidebar']}>
						<InputGroup className={styles['search']} size='sm'>
							<InputGroupAddon className={styles['searchIcon']}>
								<ProductIcon name='search' />
							</InputGroupAddon>
							<InputGroupInput
								ref={page.searchReference}
								aria-label={searchLabel}
								autoComplete='off'
								className={styles['searchInput']}
								placeholder={searchLabel}
								spellCheck={false}
								type='search'
								value={page.query}
								onChange={(event) => page.onQueryChange(event.currentTarget.value)}
							/>
						</InputGroup>
						<ul className={styles['categories']}>
							{page.categories.map((definition) => {
								const selected = !page.searching && definition.id === page.category;
								const label = intl.formatMessage(definition.label);
								const marked = newVersionInAbout && definition.id === 'about';
								return (
									<li key={definition.id}>
										<button
											aria-current={selected ? 'page' : undefined}
											aria-label={
												marked
													? intl.formatMessage(workbenchMessages.updateNewVersionAt, {
															place: label,
														})
													: undefined
											}
											className={styles['category']}
											data-selected={selected}
											data-settings-category={definition.id}
											type='button'
											onClick={() => page.onCategorySelect(definition.id)}
										>
											<ProductIcon name={definition.icon} />
											<span className={styles['navLabel']}>{label}</span>
											{marked ? <span aria-hidden='true' className={styles['mark']} /> : null}
										</button>
									</li>
								);
							})}
						</ul>
					</nav>
					<main
						ref={page.contentReference}
						className={styles['content']}
						data-settings-content={page.searching ? 'search' : page.category}
					>
						<div className={styles['column']}>
							{page.searching ? null : (
								<div className={styles['banners']}>
									<SettingsFileStatus
										control={userSettings}
										dismissed={page.isBannerDismissed('settings-file')}
										onDismiss={banner('settings-file').onDismiss}
										onOpen={props.onOpenSettingsFile}
									/>
									{page.category === 'terminal' &&
									props.terminalDefaultSettingsControl !== undefined ? (
										<TerminalDefaultsBanner
											control={props.terminalDefaultSettingsControl}
											visibility={banner('terminal-defaults')}
										/>
									) : null}
									{page.category === 'keyboard' ? (
										<KeyboardPersistenceBanner
											controller={props.keyboardShortcutController}
											visibility={banner('keyboard-persistence')}
										/>
									) : null}
									{page.category === 'notifications' &&
									props.terminalFeedbackSettingsController !== undefined &&
									banner('notification-permission').visible ? (
										<NotificationPermissionBanner
											controller={props.terminalFeedbackSettingsController}
											onDismiss={banner('notification-permission').onDismiss}
										/>
									) : null}
								</div>
							)}
							<div ref={page.childPageReference} />
							<h1
								className={styles['title']}
								hidden={page.childPageOpen}
								id='terminal-settings-title'
								tabIndex={-1}
							>
								{page.searching || currentCategory === undefined
									? intl.formatMessage(terminalSettingsMessages.pageSearchResults)
									: intl.formatMessage(currentCategory.label)}
							</h1>
							{page.searching || currentCategory?.scope === undefined ? null : (
								<p className={styles['scope']} hidden={page.childPageOpen}>
									{intl.formatMessage(currentCategory.scope)}
								</p>
							)}
							{page.searching ? (
								<div className={styles['searchPage']} data-slot='settings-search-results'>
									{page.categories.map((definition) => (
										<section
											aria-label={intl.formatMessage(definition.label)}
											className={styles['searchCategory']}
											key={definition.id}
										>
											<h2 className={styles['searchCategoryTitle']}>
												{intl.formatMessage(definition.label)}
											</h2>
											<CategoryContent
												category={definition.id}
												landedRepository={page.landedRepository}
												props={props}
												query={page.query}
												releaseNotes={page.releaseNotes}
												onUpdateThisComputer={updateThisComputer}
											/>
										</section>
									))}
									<section className={styles['searchCategory']}>
										<ConfigFileRow
											filePath={filePath}
											query={page.query}
											onOpen={props.onOpenSettingsFile}
										/>
									</section>
									<p className={styles['noMatches']} role='status'>
										{intl.formatMessage(terminalSettingsMessages.pageNoMatches)}
									</p>
								</div>
							) : (
								<div className={styles['page']} hidden={page.childPageOpen}>
									<CategoryContent
										category={page.category}
										landedRepository={page.landedRepository}
										props={props}
										query=''
										releaseNotes={page.releaseNotes}
										onUpdateThisComputer={updateThisComputer}
									/>
									{currentCategory?.configFile === true ? (
										<ConfigFileRow filePath={filePath} query='' onOpen={props.onOpenSettingsFile} />
									) : null}
								</div>
							)}
						</div>
						<div ref={page.noticeReference} className={styles['notices']} />
					</main>
					<Tooltip>
						<TooltipTrigger
							render={
								<button
									aria-label={closeLabel}
									className={styles['close']}
									data-settings-close
									type='button'
									onClick={props.onRequestClose}
								/>
							}
						>
							<ProductIcon name='close' />
						</TooltipTrigger>
						<TooltipContent side='bottom'>
							{closeLabel}
							<Kbd>Esc</Kbd>
						</TooltipContent>
					</Tooltip>
				</SettingsSurfaceSlotsContext.Provider>
			</div>
		</div>
	);
}

interface CategoryContentProps {
	readonly category: TerminalSettingsCategory;
	/** The repository whose page Settings opened on. */
	readonly landedRepository: string | null;
	/** Opens About and checks for an update of this computer; absent where Settings has no About. */
	readonly onUpdateThisComputer: (() => void) | undefined;
	readonly props: TerminalSettingsSurfaceProps;
	readonly query: string;
	readonly releaseNotes: SettingsReleaseNotesPage;
}

function CategoryContent({
	category,
	landedRepository,
	onUpdateThisComputer,
	props,
	query,
	releaseNotes,
}: CategoryContentProps): React.ReactNode {
	const userSettings = props.controller.userSettings;
	switch (category) {
		case 'about':
			return (
				<AboutSettings
					about={props.about}
					query={query}
					releaseNotes={releaseNotes}
					userSettings={userSettings}
				/>
			);
		case 'general':
			return (
				<GeneralSettings
					applicationLocaleController={props.applicationLocaleController}
					query={query}
					userSettings={userSettings}
				/>
			);
		case 'appearance':
			return (
				<AppearanceSettings
					controller={props.controller}
					fontCatalog={props.fontCatalog}
					query={query}
				/>
			);
		case 'themes':
			return <ThemeSettings controller={props.controller} query={query} />;
		case 'terminal':
			return (
				<TerminalBehaviorSettings
					defaultSettingsControl={props.terminalDefaultSettingsControl}
					interactionController={props.terminalInteractionSettingsController}
					launchProfileClient={props.terminalLaunchProfileClient}
					macosInputController={props.macosTerminalInputSettingsController}
					query={query}
					userSettings={userSettings}
					webPagesOffered={props.webPagesOffered === true}
				/>
			);
		case 'worktrees':
			return (
				<WorktreeSettings
					landedRepository={landedRepository}
					query={query}
					selectFolder={props.selectFolder}
					userSettings={userSettings}
				/>
			);
		case 'file-bar':
			return <FileBarSettings query={query} userSettings={userSettings} />;
		case 'notifications':
			return props.terminalFeedbackSettingsController === undefined ? null : (
				<NotificationSettings controller={props.terminalFeedbackSettingsController} query={query} />
			);
		case 'keyboard':
			return (
				<KeyboardShortcutSettings
					controller={props.keyboardShortcutController}
					platform={props.keyboardShortcutPlatform}
					query={query}
					takenByConfiguredCommands={props.keyboardShortcutsTakenByConfiguredCommands}
				/>
			);
		case 'machines':
			return props.machines === undefined ? null : (
				<MachineSettings
					machines={props.machines}
					query={query}
					onUpdateThisComputer={onUpdateThisComputer}
				/>
			);
		case 'agents':
			return (
				<AgentSettings
					catalog={props.agentCatalog}
					query={query}
					requestAgent={props.requestAgent}
					userSettings={userSettings}
					webPagesOffered={props.webPagesOffered === true}
				/>
			);
	}
}

interface BannerVisibility {
	readonly onDismiss: () => void;
	readonly visible: boolean;
}

interface BannerWithVisibility {
	readonly visibility: BannerVisibility;
}

const KEYBOARD_PERSISTENCE_WARNINGS = {
	'invalid-record': keyboardShortcutMessages.persistenceInvalidWarning,
	'read-failed': keyboardShortcutMessages.persistenceReadWarning,
	'write-failed': keyboardShortcutMessages.persistenceWriteWarning,
} as const satisfies Readonly<Record<string, MessageDescriptor>>;

function PersistenceBanner({
	descriptor,
	visibility,
}: {
	readonly descriptor: MessageDescriptor | null;
	readonly visibility: BannerVisibility;
}): React.ReactNode {
	const intl = useOrchbeeIntl();
	if (!visibility.visible || descriptor === null) return null;
	return <SettingsBanner title={intl.formatMessage(descriptor)} onDismiss={visibility.onDismiss} />;
}

function KeyboardPersistenceBanner({
	controller,
	visibility,
}: BannerWithVisibility & {
	readonly controller: KeyboardShortcutSettingsController;
}): React.ReactNode {
	const { persistenceIssue } = useKeyboardShortcutSettings(controller);
	return (
		<PersistenceBanner
			descriptor={
				persistenceIssue === null ? null : KEYBOARD_PERSISTENCE_WARNINGS[persistenceIssue]
			}
			visibility={visibility}
		/>
	);
}

/** Save failures show in the shared banner; only a missing defaults snapshot is reported here. */
function TerminalDefaultsBanner({
	control,
	visibility,
}: BannerWithVisibility & { readonly control: TerminalDefaultSettingsControl }): React.ReactNode {
	const snapshot = React.useSyncExternalStore(
		control.subscribe,
		control.getSnapshot,
		control.getSnapshot,
	);
	return (
		<PersistenceBanner
			descriptor={
				snapshot.failureCode === 'control-unavailable'
					? terminalSettingsMessages.scrollbackBytesControlUnavailableWarning
					: null
			}
			visibility={visibility}
		/>
	);
}
