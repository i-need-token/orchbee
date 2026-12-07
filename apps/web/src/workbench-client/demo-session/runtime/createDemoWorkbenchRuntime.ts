import { ActionRuntime } from '@orchbee/actions';
import type {
	ProjectedTerminalPresentationSnapshot,
	TerminalInteractionConfigurationSource,
} from '@orchbee/terminal';

import type { ApplicationLocaleSource } from '../../../application-locale';
import type { FileSessionPort } from '../../../file-session';
import { runApplicationCleanup } from '../../../runApplicationCleanup';
import type {
	WorkbenchAgentNameSource,
	WorkbenchAgentNavigationSubscription,
	WorkbenchAgentSource,
	WorkbenchAuthority,
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchShortcutPlatform,
	WorkbenchWorkspaceLocationSource,
} from '../../../workbench';
import type { ProjectedTerminalShortcutBindingSource } from '../../projected-terminal-actions';
import type { ProjectedTerminalPlatformEffects } from '../../projected-terminal-platform-effects';
import type { TerminalPresentationConfigurationSource } from '../../projected-terminal-renderer';
import {
	TerminalPresentationSnapshotCache,
	type ProjectedTerminalSurfaceCapability,
} from '../../projected-terminal-surface';
import {
	presentServerTerminalColors,
	type ServerTerminalColorsSource,
} from '../../server-workbench';
import { DemoClock } from '../DemoClock';
import { buildDemoStory, instantDemoCues, viewDemoScene, type DemoStory } from '../scenes';
import {
	createDemoAuthority,
	createDemoFileSessions,
	DemoSession,
	type DemoSessionOptions,
	type DemoTerminalInterfaceOptions,
} from '../session';

export interface DemoWorkbenchRuntimeOptions {
	readonly applicationLocaleSource: ApplicationLocaleSource;
	readonly ctrlCCopiesSelection: boolean;
	readonly documentElement: Pick<HTMLElement, 'dir' | 'lang'>;
	/** The home folder of the simulated machine, which paths show as `~`. */
	readonly homeDirectory: string;
	readonly interactionConfigurationSource: TerminalInteractionConfigurationSource;
	/**
	 * The colors of the terminal window beside the Workbench, which keeps a theme of its own; null
	 * paints it in the Workbench's.
	 */
	readonly interfaceColorsSource: ServerTerminalColorsSource | null;
	/** Whether terminals nobody shows keep their screens laid out, as a real terminal's would be. */
	readonly keepUnshownScreens: boolean;
	/** Whether the terminal interface's window stands beside the Desktop window, as the story tells. */
	readonly paired: boolean;
	readonly platformEffects: ProjectedTerminalPlatformEffects;
	readonly preferredLocales: readonly string[];
	readonly shortcutBindingSource: ProjectedTerminalShortcutBindingSource;
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	/** Abandons the build, which then fails with the signal's reason. */
	readonly signal: AbortSignal | null;
	/** How many of the story's steps the Session stands after: they play ahead unseen. */
	readonly steps: number;
	readonly terminalColorsSource: ServerTerminalColorsSource;
	/** The real terminal interface, which `orchbee` runs in the terminal window. */
	readonly terminalInterface: DemoTerminalInterfaceOptions;
	readonly terminalPresentationConfigurationSource: TerminalPresentationConfigurationSource;
	/** What times terminal frames; null times them with a timeout. */
	readonly view: DemoSessionOptions['view'];
}

/** The Workbench's ports onto a simulated Session, in the shape a Server Client's runtime has. */
export interface DemoWorkbenchRuntime {
	readonly actionRuntime: ActionRuntime;
	readonly agentNameSource: WorkbenchAgentNameSource;
	readonly agentObservationSource: WorkbenchAgentSource;
	readonly authority: WorkbenchAuthority;
	/** The Session's time, which the tour plays and pauses. */
	readonly clock: DemoClock;
	readonly fileSessionPort: FileSessionPort;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly session: DemoSession;
	readonly story: DemoStory;
	readonly subscribeAgentNavigation: WorkbenchAgentNavigationSubscription;
	readonly terminalSurfaceCapability: ProjectedTerminalSurfaceCapability;
	/** The terminal surfaces of the terminal window beside the Workbench, in that window's colors. */
	readonly interfaceSurfaceCapability: ProjectedTerminalSurfaceCapability;
	readonly workspaceLocationSource: WorkbenchWorkspaceLocationSource;
	dispose(): void;
}

/**
 * Builds the story's Session in memory, plays its first `steps` steps ahead with no time to see
 * them, and gives the Workbench the same ports a Server's Session gives it, so the real Workbench
 * and terminal surfaces run with no Server behind them. Its clock stands still until the tour plays
 * it.
 */
export async function createDemoWorkbenchRuntime(
	options: DemoWorkbenchRuntimeOptions,
): Promise<DemoWorkbenchRuntime> {
	const clock = new DemoClock(options.view);
	const session = new DemoSession({
		clock,
		homeDirectory: options.homeDirectory,
		keepUnshownScreens: options.keepUnshownScreens,
		locale: options.applicationLocaleSource,
		terminalInterface: options.terminalInterface,
		view: options.view,
	});
	const { signal } = options;
	// Abandoning the build stops the clock, which ends the skip under way.
	const stop = (): void => clock.dispose();
	signal?.addEventListener('abort', stop, { once: true });
	let story: DemoStory;
	try {
		signal?.throwIfAborted();
		story = buildDemoStory(session, options.homeDirectory, { paired: options.paired });
		const cues = instantDemoCues(session, session.timeline, story.view);
		for (const step of story.steps.slice(0, options.steps)) await clock.skip(step.play(cues));
		signal?.throwIfAborted();
	} catch (error) {
		session.dispose();
		clock.dispose();
		signal?.throwIfAborted();
		throw error;
	} finally {
		signal?.removeEventListener('abort', stop);
	}
	const { view } = story;
	const projectWorkspaceRuntime = session.start((publication) => viewDemoScene(publication, view));
	const authority = createDemoAuthority(session);
	const fileSessions = createDemoFileSessions(session);
	const actionRuntime = new ActionRuntime();
	const presentationSnapshots =
		new TerminalPresentationSnapshotCache<ProjectedTerminalPresentationSnapshot>();
	const terminalSurfaceCapability: ProjectedTerminalSurfaceCapability = {
		agentObservationSource: session.agentReports.observations,
		applicationLocaleSource: options.applicationLocaleSource,
		ctrlCCopiesSelection: options.ctrlCCopiesSelection,
		documentElement: options.documentElement,
		// The Desktop window shows as the focused window it would be, though it never takes the keyboard.
		focusPresentation: 'workbench',
		interactionConfigurationSource: options.interactionConfigurationSource,
		// Only a fine pointer reaches the one window a visitor may type into, so no touch screen
		// needs the bar.
		mobileInputBar: false,
		// The Session names each terminal itself as its program changes, so frames carry nothing more.
		observeTerminalMetadata: () => undefined,
		platformEffects: options.platformEffects,
		preferredLocales: options.preferredLocales,
		presentationConfigurationSource: presentServerTerminalColors(
			options.terminalPresentationConfigurationSource,
			options.terminalColorsSource,
		),
		presentationSnapshots,
		projectionClient: session.projectionClient,
		shortcutBindingSource: options.shortcutBindingSource,
		shortcutPlatform: options.shortcutPlatform,
	};
	// A visitor may click into the terminal window and type, so its focus is the page's own.
	const interfaceSurfaceCapability: ProjectedTerminalSurfaceCapability = {
		...terminalSurfaceCapability,
		focusPresentation: 'document',
		presentationConfigurationSource:
			options.interfaceColorsSource === null
				? terminalSurfaceCapability.presentationConfigurationSource
				: presentServerTerminalColors(
						options.terminalPresentationConfigurationSource,
						options.interfaceColorsSource,
					),
	};
	let disposed = false;
	return {
		actionRuntime,
		agentNameSource: session.agentReports.names,
		agentObservationSource: session.agentReports.observations,
		authority,
		clock,
		dispose: () => {
			if (disposed) return;
			disposed = true;
			presentationSnapshots.clear();
			runApplicationCleanup(
				[
					() => fileSessions.stop(),
					() => actionRuntime.dispose(),
					() => session.dispose(),
					() => clock.dispose(),
				],
				'Demo Workbench runtime cleanup failed',
			);
		},
		fileSessionPort: fileSessions.port,
		interfaceSurfaceCapability,
		projectWorkspaceRuntime,
		session,
		story,
		subscribeAgentNavigation: session.subscribeAgentNavigation,
		terminalSurfaceCapability,
		workspaceLocationSource: session.locations,
	};
}
