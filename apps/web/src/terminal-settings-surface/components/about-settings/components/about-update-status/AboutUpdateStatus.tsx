import {
	terminalSettingsMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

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

/** Why a Session move waits, as the window's notice words it. */
const SESSION_WAITS = {
	'background-programs': workbenchMessages.updateSessionBackgroundPrograms,
	busy: workbenchMessages.updateSessionBusy,
	clients: workbenchMessages.updateSessionClients,
	'host-required': workbenchMessages.updateSessionHostRequired,
	other: workbenchMessages.updateSessionOther,
} as const satisfies Readonly<Record<string, MessageDescriptor>>;

/** Why a Session move waits, as the window's notice words it while its Server moves it by itself. */
const SESSION_WAITS_BY_ITSELF = {
	...SESSION_WAITS,
	'background-programs': workbenchMessages.updateSessionBackgroundProgramsByItself,
	busy: workbenchMessages.updateSessionBusyByItself,
	clients: workbenchMessages.updateSessionClientsByItself,
} as const satisfies Readonly<Record<string, MessageDescriptor>>;

const NO_INSTALLATION: TerminalSettingsUpdateCheckStatus = {
	kind: 'unavailable',
	reason: 'installation',
};
const readNoInstallation = (): TerminalSettingsUpdateCheckStatus => NO_INSTALLATION;
const readNoOffer = (): null => null;
const readNoTerminalsLeft = (): null => null;
const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * The version this window runs and its build, and Updates, whose control is Check for updates until
 * a newer version or a move of an older Session is offered and Update after, except while that move
 * runs; while the install Update asked for runs, Update is disabled and says so. While a run is
 * under way, Check for updates is disabled and reads its stage: checking, the version and
 * percentage it downloads, or installing. Terminals left on an older Host keep Check for updates
 * and add Show terminals, which opens the Workbench's list of them, with the Workbench's notice as
 * the description while no check result shows. The card's remaining rows follow Updates.
 */
export function AboutUpdateStatus({ about, children }: AboutUpdateStatusProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { check, offer: offerSource, terminalsLeft } = about;
	const offer = React.useSyncExternalStore(
		offerSource?.subscribe ?? subscribeToNothing,
		offerSource?.getSnapshot ?? readNoOffer,
		offerSource?.getSnapshot ?? readNoOffer,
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
				installing: false,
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
			else setOfferEvents((current) => ({ ...current, installing: state === 'installing' }));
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
	let description: string;
	let tone: 'danger' | 'positive' | undefined;
	let control: React.ReactNode;
	if (updateOffer !== null) {
		description = offerDescription(intl, updateOffer);
		control =
			updateOffer.kind === 'session' && updateOffer.state === 'updating' ? null : (
				<Button
					data-about-update
					disabled={events.installing}
					size='sm'
					type='button'
					onClick={about.update}
				>
					{intl.formatMessage(
						events.installing
							? terminalSettingsMessages.pageAboutUpdatesInstalling
							: workbenchMessages.update,
					)}
				</Button>
			);
	} else {
		tone = statusTone(status);
		description =
			terminalsLeftNotice !== null && tone === undefined
				? terminalsLeftNotice.message
				: intl.formatMessage(updatesDescription(status));
		const running =
			status.kind === 'checking' || status.kind === 'downloading' || status.kind === 'installing';
		const installerOffered = status.kind === 'failed' || isSessionUnavailable(status);
		control = (
			<div className={styles['actions']}>
				{terminalsLeftNotice === null || terminalsLeft === undefined ? null : (
					<Button data-about-show-terminals size='sm' type='button' onClick={terminalsLeft.show}>
						{intl.formatMessage(workbenchMessages.updateTerminalsLeftAction, {
							count: terminalsLeftNotice.count,
						})}
					</Button>
				)}
				{installerOffered && about.downloadInstaller !== undefined ? (
					<Button
						data-about-download
						size='sm'
						type='button'
						variant='outline'
						onClick={about.downloadInstaller}
					>
						{intl.formatMessage(terminalSettingsMessages.pageAboutUpdatesDownload)}
					</Button>
				) : null}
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
					description={description}
					descriptionTone={tone}
					label={updatesLabel}
					query=''
					status={
						<span aria-live='polite' className={styles['announcement']} role='status'>
							{updateOffer === null && tone !== undefined ? description : ''}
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
 * What the offer reported since `source` began serving About: how many of its updates failed, what
 * the latest failure says, and whether a clicked install runs.
 */
interface OfferEvents {
	readonly failure: MessageDescriptor | null;
	readonly failures: number;
	readonly installing: boolean;
	readonly source: TerminalSettingsAbout['offer'];
}

function noOfferEvents(source: TerminalSettingsAbout['offer']): OfferEvents {
	return { failure: null, failures: 0, installing: false, source };
}

function updatesDescription(status: TerminalSettingsUpdateCheckStatus): MessageDescriptor {
	switch (status.kind) {
		case 'idle':
		case 'checking':
		case 'downloading':
		case 'installing':
			return terminalSettingsMessages.pageAboutUpdatesSchedule;
		case 'up-to-date':
			return terminalSettingsMessages.pageAboutUpdatesUpToDate;
		case 'failed':
			return FAILED_DESCRIPTIONS[status.phase];
		case 'unavailable':
			return UNAVAILABLE_DESCRIPTIONS[status.reason];
	}
}

/** Check for updates' label: the stage of a run under way, else the action. */
function checkLabel(
	intl: ReturnType<typeof useOrchbeeIntl>,
	status: TerminalSettingsUpdateCheckStatus,
): string {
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

/** What Updates says while Update is offered: the switch, or the Session move and why it waits. */
function offerDescription(
	intl: ReturnType<typeof useOrchbeeIntl>,
	offer: Exclude<TerminalSettingsUpdateOffer, { readonly kind: 'terminals-left' }>,
): string {
	if (offer.kind === 'client') {
		return intl.formatMessage(workbenchMessages.updateTooltip, { version: offer.version });
	}
	if (offer.state === 'updating') {
		return intl.formatMessage(workbenchMessages.updateSessionUpdating, { version: offer.version });
	}
	return intl.formatMessage(
		(offer.movesItself ? SESSION_WAITS_BY_ITSELF : SESSION_WAITS)[offer.state],
		{
			sessionVersion: offer.sessionVersion,
		},
	);
}
