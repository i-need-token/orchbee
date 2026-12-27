import {
	terminalSettingsMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import {
	clientUpdateWaitMessage,
	describeClientUpdateStep,
	type ClientUpdateProgress,
} from '../../../../../client-update-progress';
import type {
	TerminalSettingsAbout,
	TerminalSettingsUpdateCheckStatus,
	TerminalSettingsUpdateOffer,
} from '../../../../types/terminal-settings-surface';
import { SettingFailure } from '../../../setting-failure/SettingFailure';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { SettingsRow } from '../../../settings-row/SettingsRow';
import styles from './AboutUpdateStatus.module.css';

interface AboutUpdateStatusProps {
	readonly about: TerminalSettingsAbout;
	/** Rows the card holds under Updates. */
	readonly children: React.ReactNode;
}

const BUILD_LABELS = {
	development: terminalSettingsMessages.pageAboutBuildDevelopment,
	release: terminalSettingsMessages.pageAboutBuildRelease,
	test: terminalSettingsMessages.pageAboutBuildTest,
} as const satisfies Readonly<
	Record<NonNullable<TerminalSettingsAbout['build']>, MessageDescriptor>
>;

const UNAVAILABLE_DESCRIPTIONS = {
	development: terminalSettingsMessages.pageAboutUpdatesUnavailableDevelopment,
	installation: terminalSettingsMessages.pageAboutUpdatesUnavailableInstallation,
	session: terminalSettingsMessages.pageAboutUpdatesUnavailableSession,
} as const satisfies Readonly<Record<string, MessageDescriptor>>;

/** What a failed check says, by the phase its run ended in. */
const FAILED_DESCRIPTIONS = {
	check: terminalSettingsMessages.pageAboutUpdatesFailed,
	download: terminalSettingsMessages.pageAboutUpdatesDownloadFailed,
	install: terminalSettingsMessages.pageAboutUpdatesInstallFailed,
} as const satisfies Readonly<Record<string, MessageDescriptor>>;

const NO_INSTALLATION: TerminalSettingsUpdateCheckStatus = {
	kind: 'unavailable',
	reason: 'installation',
};
const readNoInstallation = (): TerminalSettingsUpdateCheckStatus => NO_INSTALLATION;
const readNoOffer = (): null => null;
const readNoProgress = (): null => null;
const readNoTerminalsLeft = (): null => null;
const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * The version this window runs and its build, and Updates, whose control is Check for updates until
 * a newer version or a move of an older Session is offered and Update after, except while that move
 * runs by itself. From a press on Update until the window switched, Update keeps its place and takes
 * no press while the description says the step; an update that waits or failed says why there, and
 * Update tries it again. While a check runs, Check for updates is disabled and reads its stage:
 * checking, the version and percentage it downloads, or installing. Terminals left on an older Host
 * keep Check for updates and add Show terminals, which opens the Workbench's list of them, with the
 * Workbench's notice as the description while no check result shows. The card's remaining rows
 * follow Updates.
 */
export function AboutUpdateStatus({ about, children }: AboutUpdateStatusProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { check, offer: offerSource, terminalsLeft } = about;
	const offer = React.useSyncExternalStore(
		offerSource?.subscribe ?? subscribeToNothing,
		offerSource?.getSnapshot ?? readNoOffer,
		offerSource?.getSnapshot ?? readNoOffer,
	);
	const progress = React.useSyncExternalStore(
		offerSource?.subscribe ?? subscribeToNothing,
		offerSource?.getProgress ?? readNoProgress,
		offerSource?.getProgress ?? readNoProgress,
	);
	const terminalsLeftNotice = React.useSyncExternalStore(
		terminalsLeft?.subscribe ?? subscribeToNothing,
		terminalsLeft?.getSnapshot ?? readNoTerminalsLeft,
		terminalsLeft?.getSnapshot ?? readNoTerminalsLeft,
	);
	const status = React.useSyncExternalStore(
		check?.subscribe ?? subscribeToNothing,
		check?.getSnapshot ?? readNoInstallation,
		check?.getSnapshot ?? readNoInstallation,
	);
	// Showing About clears a finished result and reads where the Session's job stands.
	React.useEffect(() => check?.show(), [check]);
	const [offerEvents, setOfferEvents] = React.useState(() => noOfferEvents(offerSource));
	if (offerEvents.source !== offerSource) setOfferEvents(noOfferEvents(offerSource));
	React.useEffect(() => {
		if (offerSource === undefined) return undefined;
		const fail = (failure: MessageDescriptor): void =>
			setOfferEvents((current) => ({
				failure,
				failures: current.failures + 1,
				source: offerSource,
			}));
		const stopFailed = offerSource.subscribeFailed?.((sessionStopped) =>
			fail(
				sessionStopped
					? workbenchMessages.updateFailedSessionStopped
					: workbenchMessages.updateFailed,
			),
		);
		const stopInstall = offerSource.subscribeInstall?.((state) => {
			if (state === 'failed') fail(workbenchMessages.updateInstallFailed);
		});
		return () => {
			stopFailed?.();
			stopInstall?.();
		};
	}, [offerSource]);
	const events = offerEvents.source === offerSource ? offerEvents : noOfferEvents(offerSource);
	const failureCount = events.failures + (about.updateFailureCount ?? 0);
	// What the offer's own failure says, else that Update had nothing to carry out.
	const failureMessage = events.failure ?? workbenchMessages.updateUnavailable;

	const updatesLabel = intl.formatMessage(terminalSettingsMessages.pageAboutUpdatesLabel);
	const updateOffer = offer?.kind === 'terminals-left' ? null : offer;
	let words: UpdatesWords;
	let control: React.ReactNode;
	const installer =
		about.downloadInstaller === undefined ? null : (
			<Button
				data-about-download
				size='sm'
				type='button'
				variant='outline'
				onClick={about.downloadInstaller}
			>
				{intl.formatMessage(terminalSettingsMessages.pageAboutUpdatesDownload)}
			</Button>
		);
	if (updateOffer !== null) {
		const updating = progress?.kind === 'running';
		words = offerWords(intl, updateOffer, progress);
		control =
			updateOffer.kind === 'session' && updateOffer.state === 'updating' && !updating ? null : (
				<div className={styles['actions']}>
					{words.installerOffered === true ? installer : null}
					<Button
						className={styles['update']}
						data-about-update
						disabled={updating}
						focusableWhenDisabled
						size='sm'
						type='button'
						onClick={about.update}
					>
						{intl.formatMessage(workbenchMessages.update)}
					</Button>
				</div>
			);
	} else {
		words = checkWords(intl, status, terminalsLeftNotice?.message);
		const running =
			status.kind === 'checking' || status.kind === 'downloading' || status.kind === 'installing';
		control = (
			<div className={styles['actions']}>
				{terminalsLeftNotice === null || terminalsLeft === undefined ? null : (
					<Button data-about-show-terminals size='sm' type='button' onClick={terminalsLeft.show}>
						{intl.formatMessage(workbenchMessages.updateTerminalsLeftAction, {
							count: terminalsLeftNotice.count,
						})}
					</Button>
				)}
				{words.installerOffered === true ? installer : null}
				<Button
					className={styles['check']}
					data-about-check
					disabled={running || status.kind === 'unavailable' || check === undefined}
					size='sm'
					type='button'
					variant='outline'
					onClick={check?.start}
				>
					{checkLabel(intl, status)}
				</Button>
			</div>
		);
	}
	return (
		<>
			{failureCount > 0 ? (
				<SettingFailure key={failureCount} message={intl.formatMessage(failureMessage)} />
			) : null}
			<SettingsGroup>
				{about.version === null ? null : (
					<SettingsRow
						description={
							about.build === null ? null : intl.formatMessage(BUILD_LABELS[about.build])
						}
						label={intl.formatMessage(terminalSettingsMessages.pageAboutVersionLabel)}
						query=''
					>
						<span className={styles['value']} data-about-version>
							{about.version}
						</span>
					</SettingsRow>
				)}
				<SettingsRow
					description={words.description}
					descriptionTone={words.tone}
					label={updatesLabel}
					query=''
					status={
						<span aria-live='polite' className={styles['announcement']} role='status'>
							{words.announcement}
						</span>
					}
				>
					{control}
				</SettingsRow>
				{children}
			</SettingsGroup>
		</>
	);
}

/**
 * What the offer reported since `source` began serving About: how many of its updates failed, and
 * what the latest failure says.
 */
interface OfferEvents {
	readonly failure: MessageDescriptor | null;
	readonly failures: number;
	readonly source: TerminalSettingsAbout['offer'];
}

function noOfferEvents(source: TerminalSettingsAbout['offer']): OfferEvents {
	return { failure: null, failures: 0, source };
}

/** What the Updates row says, and what its live region says of that by itself, if anything. */
interface UpdatesWords {
	readonly announcement: string;
	readonly description: string;
	/** Installing from orchbee.com stays open, which the description says. */
	readonly installerOffered?: boolean | undefined;
	readonly tone?: 'danger' | 'positive' | undefined;
}

/** The words of Updates while nothing is offered: a check's, or the notice of terminals left. */
function checkWords(
	intl: IntlShape,
	status: TerminalSettingsUpdateCheckStatus,
	terminalsLeftMessage: string | undefined,
): UpdatesWords {
	const tone = statusTone(status);
	const description = intl.formatMessage(updatesDescription(status));
	return {
		announcement: tone === undefined ? '' : description,
		description: tone === undefined ? (terminalsLeftMessage ?? description) : description,
		installerOffered: status.kind === 'failed' || isSessionUnavailable(status),
		tone,
	};
}

function updatesDescription(status: TerminalSettingsUpdateCheckStatus): MessageDescriptor {
	switch (status.kind) {
		case 'idle':
		case 'checking':
		case 'downloading':
		case 'installing':
			return terminalSettingsMessages.pageAboutUpdatesHourly;
		case 'up-to-date':
			return terminalSettingsMessages.pageAboutUpdatesUpToDate;
		case 'failed':
			return FAILED_DESCRIPTIONS[status.phase];
		case 'unavailable':
			return UNAVAILABLE_DESCRIPTIONS[status.reason];
	}
}

/** Check for updates' label: the stage of a run under way, else the action. */
function checkLabel(intl: IntlShape, status: TerminalSettingsUpdateCheckStatus): string {
	if (status.kind === 'checking') {
		return intl.formatMessage(terminalSettingsMessages.pageAboutUpdatesChecking);
	}
	if (status.kind === 'downloading') {
		return intl.formatMessage(terminalSettingsMessages.pageAboutUpdatesDownloading, {
			progress: status.percent / 100,
			version: status.version,
		});
	}
	if (status.kind === 'installing') {
		return intl.formatMessage(terminalSettingsMessages.pageAboutUpdatesInstalling);
	}
	return intl.formatMessage(terminalSettingsMessages.pageAboutUpdatesCheck);
}

/** A Session too old to run checks, like a failed check, leaves installing from orchbee.com open. */
function isSessionUnavailable(status: TerminalSettingsUpdateCheckStatus): boolean {
	return status.kind === 'unavailable' && status.reason === 'session';
}

function statusTone(status: TerminalSettingsUpdateCheckStatus): 'danger' | 'positive' | undefined {
	if (status.kind === 'up-to-date') return 'positive';
	if (status.kind === 'failed') return 'danger';
	return undefined;
}

type UpdateOffer = Exclude<TerminalSettingsUpdateOffer, { readonly kind: 'terminals-left' }>;

/**
 * The words of Updates while Update is offered: the step of an update under way, why one stopped,
 * else what the press does.
 */
function offerWords(
	intl: IntlShape,
	offer: UpdateOffer,
	progress: ClientUpdateProgress | null,
): UpdatesWords {
	if (progress === null) return { announcement: '', description: offerDescription(intl, offer) };
	if (progress.kind === 'running') {
		return {
			// The percentage is seen; said, it would interrupt at every step of it.
			announcement: describeClientUpdateStep(intl, { ...progress, percent: null }, offer),
			description: describeClientUpdateStep(intl, progress, offer),
		};
	}
	const { movesItself, reason } = progress;
	const failed = (failure: MessageDescriptor, installerOffered: boolean): UpdatesWords => {
		const description = intl.formatMessage(failure);
		return { announcement: description, description, installerOffered, tone: 'danger' };
	};
	switch (reason) {
		case 'check-failed':
			return failed(FAILED_DESCRIPTIONS.check, true);
		case 'download-failed':
			return failed(FAILED_DESCRIPTIONS.download, true);
		case 'install-failed':
			return failed(FAILED_DESCRIPTIONS.install, true);
		case 'launch-failed':
			return failed(workbenchMessages.updateFailed, false);
		case 'session-stopped':
			return failed(workbenchMessages.updateFailedSessionStopped, false);
		case 'background-programs':
		case 'busy':
		case 'clients':
		case 'host-required':
		case 'other': {
			const description = intl.formatMessage(
				clientUpdateWaitMessage('window', reason, movesItself),
			);
			return { announcement: description, description };
		}
	}
}

/** What a press on Update does, or the Session move and why it waits. */
function offerDescription(intl: IntlShape, offer: UpdateOffer): string {
	switch (offer.kind) {
		case 'available':
			return intl.formatMessage(terminalSettingsMessages.pageAboutUpdatesAvailable, {
				version: offer.version,
			});
		case 'client':
			return intl.formatMessage(workbenchMessages.updateTooltip, { version: offer.version });
		case 'session':
			return offer.state === 'updating'
				? intl.formatMessage(workbenchMessages.updateSessionUpdating, { version: offer.version })
				: intl.formatMessage(clientUpdateWaitMessage('session', offer.state, offer.movesItself), {
						sessionVersion: offer.sessionVersion,
					});
	}
}
