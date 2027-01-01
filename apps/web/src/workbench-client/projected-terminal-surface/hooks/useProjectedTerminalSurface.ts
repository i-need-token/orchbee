import { useMemoizedFn } from '@orchbee/foundation/react';
import type { ProjectedPasteReview } from '@orchbee/terminal';
import type {
	WorkbenchTerminalPresentation,
	WorkbenchTerminalSurfaceProps,
} from '../../../workbench';
import * as React from 'react';

import type { ProjectedTerminalControlPresentation } from '../../projected-terminal-actions';
import {
	createTerminalTrailingBlankRowsPresentationSource,
	startProjectedTerminalRenderer,
	type MobileTerminalInputState,
	type MobileTerminalKey,
	type MobileTerminalModifier,
	type ProjectedTerminalOutcome,
} from '../../projected-terminal-renderer';
import type { ProjectedTerminalConnectionState } from '../components/projected-terminal-connection-status/ProjectedTerminalConnectionStatus';
import {
	ProjectedTerminalSurfaceCapabilityContext,
	type ProjectedTerminalHolder,
	type ProjectedTerminalMachineState,
	type ProjectedTerminalRuntimeState,
	type ProjectedTerminalStop,
	type ProjectedTerminalSurfaceCapability,
} from '../contexts/projected-terminal-surface-capability';
import { MountedTerminalProjectionRequest } from '../model/MountedTerminalProjectionRequest';
import {
	ProjectedTerminalRecoveryController,
	type ProjectedTerminalRecoveryState,
} from '../model/ProjectedTerminalRecoveryController';
import { runApplicationCleanup } from '../../../runApplicationCleanup';
import type {
	ProjectedTerminalLaunchFailureView,
	ProjectedTerminalSurfaceView,
} from '../types/projected-terminal-surface-view';
import { useProjectedTerminalQuotaResume } from './useProjectedTerminalQuotaResume';

interface PendingPasteDecision {
	readonly abort: () => void;
	readonly resolve: (approved: boolean) => void;
	readonly signal: AbortSignal;
}

interface PresentationRecoveryState {
	readonly presentationId: string;
	readonly state: ProjectedTerminalRecoveryState;
}

interface PresentationMobileInputState {
	readonly presentationId: string;
	readonly state: MobileTerminalInputState;
}

interface PresentationControl {
	readonly liveCropped: boolean;
	readonly outcome: ProjectedTerminalOutcome | undefined;
	readonly presentation: ProjectedTerminalControlPresentation;
	readonly presentationId: string;
}

const unavailableMobileInputState: MobileTerminalInputState = {
	alt: false,
	control: false,
	focused: false,
	readiness: { kind: 'unavailable' },
};

type ProjectedTerminalSessionPolicy = 'project' | 'retain';

const subscribeToNothing = (): (() => void) => () => undefined;
const readServing = (): ProjectedTerminalRuntimeState => 'serving';
const readNoMachine = (): ProjectedTerminalMachineState | null => null;
const readNoHolder = (): ProjectedTerminalHolder | null => null;
const readNoSessions = (): null => null;
const readNoStop = (): ProjectedTerminalStop | null => null;

type ProjectedTerminalSurfaceWorkbenchHost = Pick<
	WorkbenchTerminalSurfaceProps,
	'actionRuntime' | 'actionScope' | 'admitBellEffect' | 'autoFocus' | 'bindActionContextProvider'
> &
	Partial<
		Pick<
			WorkbenchTerminalSurfaceProps,
			| 'closeTerminal'
			| 'createChildTerminal'
			| 'createTab'
			| 'restoreTerminal'
			| 'restoreFolderGone'
			| 'focusRequest'
			| 'hoverFile'
			| 'onPresentationReady'
			| 'presentationMode'
			| 'onTerminalEdit'
			| 'notifications'
			| 'openFile'
			| 'probeFile'
			| 'viewportRef'
			| 'webLinks'
			| 'wholePath'
		>
	>;

type WorkbenchTerminalFileOpener = NonNullable<WorkbenchTerminalSurfaceProps['openFile']>;
type WorkbenchTerminalFileProbe = NonNullable<WorkbenchTerminalSurfaceProps['probeFile']>;
type WorkbenchTerminalHoverFile = NonNullable<WorkbenchTerminalSurfaceProps['hoverFile']>;
type WorkbenchTerminalWebLinks = NonNullable<WorkbenchTerminalSurfaceProps['webLinks']>;
type WorkbenchTerminalWholePath = NonNullable<WorkbenchTerminalSurfaceProps['wholePath']>;

const NOTHING_RESTS = (): void => undefined;
/** What a link answers once the host stops opening files, until the terminal starts again without. */
const NO_FILE_OPENER = { code: 'unsupported', kind: 'failed', retryable: false } as const;
/** Where a web link's bar opens it second once the host stops opening them. */
const SYSTEM_BROWSER_WAY = { kind: 'system-browser', onlyOn: null } as const;

export function useProjectedTerminalSurface(
	presentation: WorkbenchTerminalPresentation,
	workbenchHost?: ProjectedTerminalSurfaceWorkbenchHost,
): ProjectedTerminalSurfaceView {
	const actionRuntime = workbenchHost?.actionRuntime;
	const actionScope = workbenchHost?.actionScope;
	const admitBellEffect = workbenchHost?.admitBellEffect;
	const autoFocus = workbenchHost?.autoFocus ?? false;
	const bindActionContextProvider = workbenchHost?.bindActionContextProvider;
	const closeTerminal = workbenchHost?.closeTerminal;
	const createChildTerminal = workbenchHost?.createChildTerminal;
	const createTab = workbenchHost?.createTab;
	const restoreTerminal = workbenchHost?.restoreTerminal;
	const restoreFolderGone = workbenchHost?.restoreFolderGone ?? false;
	const focusRequest = workbenchHost?.focusRequest ?? 0;
	const onPresentationReady = workbenchHost?.onPresentationReady;
	const onTerminalEdit = workbenchHost?.onTerminalEdit;
	const notifications = workbenchHost?.notifications;
	const openFile = workbenchHost?.openFile;
	// Whether the host opens files decides, as the terminal starts, whether its file links are live.
	const opensFiles = openFile !== undefined;
	const hoverFile = workbenchHost?.hoverFile;
	const probeFile = workbenchHost?.probeFile;
	// Whether the host can tell, as the terminal starts, decides whether file links wait for it.
	const probesFiles = probeFile !== undefined;
	const webLinks = workbenchHost?.webLinks;
	// Whether the host opens web addresses decides, as the terminal starts, what a link's bar offers.
	const opensWebLinks = webLinks !== undefined;
	const wholePath = workbenchHost?.wholePath;
	const presentationMode = workbenchHost?.presentationMode ?? 'active';
	const viewportRef = workbenchHost?.viewportRef;
	const capability = React.useContext(ProjectedTerminalSurfaceCapabilityContext);
	const root = React.useRef<HTMLDivElement>(null);
	const launchFailureRoot = React.useRef<HTMLElement>(null);
	const appliedFocusRequest = React.useRef(0);
	const recoveryController = React.useRef<{
		readonly controller: ProjectedTerminalRecoveryController;
		readonly presentationId: string;
	} | null>(null);
	const [presentationRecovery, setPresentationRecovery] =
		React.useState<PresentationRecoveryState | null>(null);
	const [presentationMobileInput, setPresentationMobileInput] =
		React.useState<PresentationMobileInputState | null>(null);
	const [presentationControl, setPresentationControl] = React.useState<PresentationControl | null>(
		null,
	);
	const [pasteReview, setPasteReview] = React.useState<ProjectedPasteReview | null>(null);
	const pendingPasteDecision = React.useRef<PendingPasteDecision | null>(null);
	const projectable =
		presentation.lifecycle.kind === 'running' ||
		presentation.lifecycle.kind === 'exited' ||
		presentation.lifecycle.kind === 'failed';
	const sessionPolicy: ProjectedTerminalSessionPolicy =
		presentationMode === 'retained' ? 'retain' : 'project';
	const sessionPolicyReference = React.useRef(sessionPolicy);
	sessionPolicyReference.current = sessionPolicy;
	// Without a published state, every terminal keeps its own recovery.
	const runtimeSource = capability?.terminalRuntimeSource;
	const runtimeState = React.useSyncExternalStore(
		runtimeSource?.subscribe ?? subscribeToNothing,
		runtimeSource?.getSnapshot ?? readServing,
	);
	// The machine this terminal runs on speaks for it as the Session's state does for every terminal.
	const machineState = React.useSyncExternalStore(
		runtimeSource?.subscribe ?? subscribeToNothing,
		runtimeSource === undefined
			? readNoMachine
			: () => runtimeSource.getMachineSnapshot(presentation.presentationId),
	);
	// The Session that keeps the machine connections while the machine is held by it, and the
	// Sessions the switcher lists, read only then.
	const holder = React.useSyncExternalStore(
		runtimeSource?.subscribe ?? subscribeToNothing,
		runtimeSource === undefined
			? readNoHolder
			: () => runtimeSource.getHolderSnapshot(presentation.presentationId),
	);
	const sessionSwitch = holder === null ? undefined : capability?.sessionSwitch;
	const listedSessions = React.useSyncExternalStore(
		sessionSwitch?.subscribe ?? subscribeToNothing,
		sessionSwitch?.getSnapshot ?? readNoSessions,
	);
	// A terminal its machine stopped for good never runs again, whatever that machine does now.
	const stop = React.useSyncExternalStore(
		runtimeSource?.subscribe ?? subscribeToNothing,
		runtimeSource === undefined
			? readNoStop
			: () => runtimeSource.getStopSnapshot(presentation.presentationId),
	);
	const served = runtimeState === 'serving' && machineState === null && stop === null;
	const servedReference = React.useRef(served);
	servedReference.current = served;
	// The renderer hears an end first, but the surface names it only once the Presentation has
	// ended too, so a composition decides when the person sees it, as the Server path holds a pane
	// whose shell exited cleanly while the Server closes it.
	const ended =
		presentation.lifecycle.kind === 'exited' || presentation.lifecycle.kind === 'failed';
	const creationFailed =
		presentation.lifecycle.kind === 'launch-failed' || presentation.lifecycle.kind === 'unbound';
	// Read on every render: the record changes only with a new lifecycle, which renders again.
	const launchFailure = creationFailed
		? describeLaunchFailure(capability?.readTerminalLaunchFailure, presentation.presentationId)
		: null;
	const currentRecovery =
		presentationRecovery?.presentationId === presentation.presentationId
			? presentationRecovery.state
			: undefined;
	const reportPresentationReady = useMemoizedFn(
		(readiness: Parameters<WorkbenchTerminalSurfaceProps['onPresentationReady']>[0]): void => {
			if (presentationMode !== 'retained') onPresentationReady?.(readiness);
		},
	);
	const reportTerminalEdit = useMemoizedFn(() => {
		if (presentationMode === 'active') onTerminalEdit?.();
	});
	const openLinkedFile = useMemoizedFn(
		(target: Parameters<WorkbenchTerminalFileOpener>[0], signal: AbortSignal) =>
			openFile === undefined ? Promise.resolve(NO_FILE_OPENER) : openFile(target, signal),
	);
	const probeLinkedFile = useMemoizedFn(
		(target: Parameters<WorkbenchTerminalFileProbe>[0], signal: AbortSignal) =>
			probeFile === undefined ? Promise.resolve(null) : probeFile(target, signal),
	);
	const hoverLinkedFile = useMemoizedFn(
		(link: Parameters<WorkbenchTerminalHoverFile>[0]) => hoverFile?.(link) ?? NOTHING_RESTS,
	);
	const openWebLink = useMemoizedFn(
		(...[url, way, signal]: Parameters<WorkbenchTerminalWebLinks['open']>) =>
			webLinks === undefined ? Promise.resolve(NO_FILE_OPENER) : webLinks.open(url, way, signal),
	);
	const otherWebLinkWay = useMemoizedFn(
		(url: string) => webLinks?.otherWay(url) ?? SYSTEM_BROWSER_WAY,
	);
	const wholeLinkedPath = useMemoizedFn(
		(target: Parameters<WorkbenchTerminalWholePath>[0]) =>
			wholePath?.(target) ?? Promise.resolve(null),
	);

	const settlePasteReview = useMemoizedFn((approved: boolean): void => {
		const pending = pendingPasteDecision.current;
		if (pending === null) return;
		pendingPasteDecision.current = null;
		pending.signal.removeEventListener('abort', pending.abort);
		setPasteReview(null);
		pending.resolve(approved);
	});
	const reviewPaste = useMemoizedFn(
		(review: ProjectedPasteReview, signal: AbortSignal): Promise<boolean> => {
			settlePasteReview(false);
			if (signal.aborted) return Promise.resolve(false);
			return new Promise<boolean>((resolve) => {
				const pending: PendingPasteDecision = {
					abort: () => {
						if (pendingPasteDecision.current === pending) settlePasteReview(false);
					},
					resolve,
					signal,
				};
				pendingPasteDecision.current = pending;
				setPasteReview(review);
				signal.addEventListener('abort', pending.abort, { once: true });
				if (signal.aborted) pending.abort();
			});
		},
	);
	const sendMobileKey = useMemoizedFn((key: MobileTerminalKey): boolean => {
		const recovery = recoveryController.current;
		return recovery?.presentationId === presentation.presentationId
			? recovery.controller.sendMobileKey(key)
			: false;
	});
	const toggleMobileKeyboard = useMemoizedFn((): boolean => {
		const recovery = recoveryController.current;
		return recovery?.presentationId === presentation.presentationId
			? recovery.controller.toggleMobileKeyboard()
			: false;
	});
	const toggleMobileModifier = useMemoizedFn((modifier: MobileTerminalModifier): void => {
		const recovery = recoveryController.current;
		if (recovery?.presentationId === presentation.presentationId) {
			recovery.controller.toggleMobileModifier(modifier);
		}
	});
	// The pressed button leaves with the view-only notice, so the keyboard goes to the terminal
	// unless the person has moved it elsewhere meanwhile.
	const takeControl = useMemoizedFn((): void => {
		const recovery = recoveryController.current;
		if (recovery?.presentationId !== presentation.presentationId) return;
		void recovery.controller.takeControl().then((taken) => {
			const ownerDocument = root.current?.ownerDocument;
			const focused = ownerDocument?.activeElement;
			if (
				!taken ||
				recoveryController.current !== recovery ||
				(focused !== ownerDocument?.body && !root.current?.contains(focused ?? null))
			) {
				return;
			}
			recovery.controller.focusTerminal();
		});
	});
	if (capability === null) {
		throw new Error('ProjectedTerminalSurface requires its client capability.');
	}

	React.useEffect(() => {
		if (!projectable) return;
		let cancelled = false;
		let preparedProjectionRequest: MountedTerminalProjectionRequest | undefined;
		const controller = new ProjectedTerminalRecoveryController({
			onActivationReady: () => reportPresentationReady('activation-ready'),
			onDisplayReady: () => reportPresentationReady('display-ready'),
			onRedrawn: () => reportPresentationReady('redraw-ready'),
			onRetainedSnapshot: (snapshot) => {
				capability.presentationSnapshots?.set(presentation.presentationId, snapshot);
			},
			onStateChange: (state) => {
				if (!cancelled) {
					setPresentationRecovery({
						presentationId: presentation.presentationId,
						state,
					});
				}
			},
			open: () => {
				const request = new MountedTerminalProjectionRequest(
					root.current,
					presentation.presentationId,
					capability.projectionClient,
					capability.presentationConfigurationSource,
				);
				preparedProjectionRequest = request;
				return request;
			},
			startRenderer: (attachment) => {
				const presentationConfigurationSource =
					preparedProjectionRequest?.takePresentationConfigurationSource() ??
					capability.presentationConfigurationSource;
				preparedProjectionRequest = undefined;
				const readPasteRoute = capability.readTerminalPasteRoute;
				const trailingBlankRowsPresentationSource =
					createTerminalTrailingBlankRowsPresentationSource({
						agentObservationSource: capability.agentObservationSource,
						presentationId: presentation.presentationId,
					});
				return startProjectedTerminalRenderer(
					root.current,
					capability.documentElement,
					capability.preferredLocales,
					capability.shortcutPlatform,
					attachment.bootstrap,
					attachment.transport,
					undefined,
					capability.platformEffects,
					presentationConfigurationSource,
					reviewPaste,
					(metadata) => capability.observeTerminalMetadata(presentation.presentationId, metadata),
					capability.shortcutBindingSource,
					capability.terminalCompletionReminderObserver,
					capability.inputConfigurationSource,
					actionRuntime === undefined ||
						actionScope === undefined ||
						admitBellEffect === undefined ||
						bindActionContextProvider === undefined
						? undefined
						: {
								admitBellEffect,
								onTerminalEdit: reportTerminalEdit,
								notifications,
								bindContextProvider: bindActionContextProvider,
								hoverFile: hoverLinkedFile,
								openFile: opensFiles ? openLinkedFile : undefined,
								probeFile: probesFiles ? probeLinkedFile : undefined,
								runtime: actionRuntime,
								scope: actionScope,
								viewport: viewportRef?.current,
								webLinks: opensWebLinks
									? { open: openWebLink, otherWay: otherWebLinkWay }
									: undefined,
								wholePath: wholeLinkedPath,
							},
					capability.interactionConfigurationSource,
					capability.presentationSnapshots?.get(presentation.presentationId),
					capability.applicationLocaleSource,
					trailingBlankRowsPresentationSource,
					capability.ctrlCCopiesSelection,
					readPasteRoute === undefined
						? undefined
						: () => readPasteRoute(presentation.presentationId),
				);
			},
		});
		recoveryController.current = { controller, presentationId: presentation.presentationId };
		const mobileInputSubscription = controller.subscribeMobileInputState(() => {
			if (cancelled) return;
			setPresentationMobileInput({
				presentationId: presentation.presentationId,
				state: controller.getMobileInputState(),
			});
		});
		setPresentationMobileInput({
			presentationId: presentation.presentationId,
			state: controller.getMobileInputState(),
		});
		const controlSubscription = controller.subscribeControlPresentation(() => {
			if (cancelled) return;
			setPresentationControl({
				liveCropped: controller.isLiveCropped(),
				outcome: controller.getTerminalOutcome(),
				presentation: controller.getControlPresentation(),
				presentationId: presentation.presentationId,
			});
		});
		// A terminal mounted while the Server replaces its Worker, or while its machine's node serves
		// none, waits for it before attaching.
		if (!servedReference.current) controller.hold();
		if (sessionPolicyReference.current === 'retain') controller.retain();
		else controller.start();
		return () => {
			if (cancelled) return;
			cancelled = true;
			setPresentationControl((current) =>
				current?.presentationId === presentation.presentationId ? null : current,
			);
			if (recoveryController.current?.controller === controller) {
				recoveryController.current = null;
			}
			runApplicationCleanup(
				[
					() => settlePasteReview(false),
					() => mobileInputSubscription.dispose(),
					() => controlSubscription.dispose(),
					() => controller.dispose(),
				],
				'Projected terminal cleanup failed',
			);
		};
	}, [
		actionRuntime,
		actionScope,
		admitBellEffect,
		bindActionContextProvider,
		capability,
		hoverLinkedFile,
		notifications,
		openLinkedFile,
		openWebLink,
		opensFiles,
		opensWebLinks,
		otherWebLinkWay,
		probeLinkedFile,
		probesFiles,
		presentation.presentationId,
		projectable,
		reviewPaste,
		reportPresentationReady,
		reportTerminalEdit,
		settlePasteReview,
		viewportRef,
		wholeLinkedPath,
	]);
	React.useLayoutEffect(() => {
		const recovery = recoveryController.current;
		if (recovery?.presentationId !== presentation.presentationId) return;
		if (sessionPolicy === 'retain') recovery.controller.retain();
		else {
			recovery.controller.resume();
			recovery.controller.start();
		}
	}, [presentation.presentationId, sessionPolicy]);
	// Reconnecting holds every attachment and drops what is typed, as an unreachable machine holds
	// its own; serving attaches each shown terminal at once.
	React.useEffect(() => {
		const recovery = recoveryController.current;
		if (recovery?.presentationId !== presentation.presentationId) return;
		if (served) recovery.controller.release();
		else recovery.controller.hold();
	}, [presentation.presentationId, projectable, served]);
	React.useLayoutEffect(() => {
		if (presentationMode === 'retained') return;
		if (!projectable || currentRecovery?.kind === 'failed' || !served) {
			reportPresentationReady('display-ready');
			reportPresentationReady('activation-ready');
			reportPresentationReady('redraw-ready');
		}
	}, [currentRecovery?.kind, presentationMode, projectable, reportPresentationReady, served]);
	React.useEffect(() => {
		if (presentationMode !== 'active' || !autoFocus || currentRecovery?.kind !== 'ready') return;
		const recovery = recoveryController.current;
		if (recovery?.presentationId !== presentation.presentationId) return;
		const explicitlyRequested = focusRequest > appliedFocusRequest.current;
		const element = root.current;
		// Leaving a menu can re-enable terminal autofocus after Find took the keyboard.
		if (!explicitlyRequested && element?.contains(element.ownerDocument.activeElement)) return;
		if (explicitlyRequested) appliedFocusRequest.current = focusRequest;
		recovery.controller.focusTerminal();
	}, [
		autoFocus,
		currentRecovery?.kind,
		focusRequest,
		presentation.presentationId,
		presentationMode,
	]);
	// A host whose window shows as focused without the page's focus shows the terminal the Workbench
	// would focus as focused, and every other one as not.
	const workbenchFocus = capability?.focusPresentation === 'workbench';
	React.useEffect(() => {
		if (!workbenchFocus) return;
		const recovery = recoveryController.current;
		if (recovery?.presentationId !== presentation.presentationId) return;
		recovery.controller.presentFocus(presentationMode === 'active' && autoFocus);
	}, [
		autoFocus,
		currentRecovery?.kind,
		presentation.presentationId,
		presentationMode,
		workbenchFocus,
	]);
	// Without this, focus stays on the document body, where Tab starts from the sidebar.
	React.useEffect(() => {
		if (presentationMode !== 'active' || !autoFocus || !creationFailed) return;
		launchFailureRoot.current?.focus({ preventScroll: true });
	}, [autoFocus, creationFailed, focusRequest, presentationMode]);

	const retryProjection = (): void => {
		if (recoveryController.current?.presentationId === presentation.presentationId) {
			recoveryController.current.controller.retry();
		}
	};
	let projectionState: ProjectedTerminalSurfaceView['projectionState'] = 'inactive';
	let connectionStatus: ProjectedTerminalConnectionState | null = null;
	if (projectable) projectionState = 'requested';
	if (projectable && !ended && runtimeState !== 'serving') {
		// The Server's state speaks for every running terminal over its own attachment's.
		projectionState = runtimeState === 'reconnecting' ? 'recovering' : 'failed';
		connectionStatus =
			runtimeState === 'reconnecting'
				? { kind: 'reconnecting' }
				: { kind: 'given-up', onQuitAll: capability.quitAll ?? null };
	} else if (projectable && !ended && stop !== null) {
		projectionState = 'failed';
		connectionStatus =
			stop.reason === 'removed'
				? { kind: 'removed' }
				: { kind: 'stopped', machine: runtimeSource?.getMachineLabel(stop.machine) ?? null };
	} else if (projectable && !ended && machineState !== null) {
		projectionState =
			machineState === 'reconnecting' || machineState === 'updating' ? 'recovering' : 'failed';
		const updates = capability.machineUpdates;
		// The switcher offers the holding Session only where it lists it by the name the hub gave;
		// letter case does not tell Sessions apart.
		const holding = holder?.session ?? null;
		const listed =
			holding === null
				? undefined
				: listedSessions?.find((row) => row.name.toLowerCase() === holding.toLowerCase());
		connectionStatus = {
			holder:
				holder === null
					? null
					: { label: listed?.label ?? null, session: holding, version: holder.version },
			kind: 'machine',
			onSwitchSession:
				holding === null || listed === undefined || sessionSwitch === undefined
					? null
					: () => sessionSwitch.switchTo(holding),
			onUpdate: updates === undefined ? null : () => updates.update(presentation.presentationId),
			onUpdateThisComputer: updates === undefined ? null : () => updates.updateThisComputer(),
			state: machineState,
		};
	} else if (currentRecovery?.kind === 'recovering') {
		projectionState = 'recovering';
		connectionStatus = { kind: 'recovering' };
	} else if (currentRecovery?.kind === 'failed') {
		projectionState = 'failed';
		connectionStatus = { kind: 'disconnected', onRetry: retryProjection };
	}
	const mobileInputState =
		presentationMobileInput?.presentationId === presentation.presentationId
			? presentationMobileInput.state
			: unavailableMobileInputState;
	const currentControl =
		presentationControl?.presentationId === presentation.presentationId
			? presentationControl
			: null;
	const controlPresentation = currentControl?.presentation ?? 'none';
	const quotaResume = useProjectedTerminalQuotaResume({
		actionRuntime,
		actionScope,
		controls: connectionStatus === null && controlPresentation === 'none',
		presentationId: presentation.presentationId,
		source: capability?.quotaResumes,
	});
	const takeFocusBack = useMemoizedFn((): void => {
		recoveryController.current?.controller.focusTerminal();
	});
	return {
		approvePaste: () => settlePasteReview(true),
		cancelPaste: () => settlePasteReview(false),
		closeTerminal: closeTerminal === undefined ? null : () => closeTerminal('button'),
		connectionStatus,
		controlPresentation,
		createChildTerminal:
			createChildTerminal === undefined ? null : () => createChildTerminal('button'),
		createTab: () => createTab?.('button'),
		launchFailure,
		launchFailureRoot,
		restoreFolderGone,
		restoreTerminal: restoreTerminal ?? null,
		liveCropped: currentControl?.liveCropped === true,
		mobileInputBar: capability?.mobileInputBar !== false,
		mobileInputState,
		pasteReview,
		projectionState,
		// A terminal without a live attachment shows why it has none.
		quotaResume: connectionStatus === null && !ended ? quotaResume : null,
		root,
		sendMobileKey,
		takeControl,
		takeFocusBack,
		terminalOutcome: ended ? (currentControl?.outcome ?? null) : null,
		toggleMobileKeyboard,
		toggleMobileModifier,
	};
}

function describeLaunchFailure(
	read: ProjectedTerminalSurfaceCapability['readTerminalLaunchFailure'],
	presentationId: WorkbenchTerminalPresentation['presentationId'],
): ProjectedTerminalLaunchFailureView {
	if (read === undefined) return { directory: null, executable: null, kind: 'failed' };
	const failure = read(presentationId);
	if (failure === null) return { kind: 'unavailable' };
	switch (failure.kind) {
		case 'directory-unavailable':
			return { directory: failure.directory, kind: 'directory-unavailable' };
		case 'ended-before-restart':
			return failure;
		case 'failed':
			return { directory: failure.directory, executable: failure.executable, kind: 'failed' };
	}
}
