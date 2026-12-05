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
import { buildChapterOne, buildSwarm, viewDemoScene } from '../scenes';
import {
	createDemoAuthority,
	createDemoFileSessions,
	DemoSession,
	type DemoSessionOptions,
} from '../session';

/** Which simulated Session the page shows. */
export type DemoSceneChoice =
	| { readonly kind: 'chapter-one' }
	/** The many-Agent scene, with this many Agents in all. */
	| { readonly agents: number; readonly kind: 'swarm' };

export interface DemoWorkbenchRuntimeOptions {
	readonly applicationLocaleSource: ApplicationLocaleSource;
	readonly ctrlCCopiesSelection: boolean;
	readonly documentElement: Pick<HTMLElement, 'dir' | 'lang'>;
	/** The home folder of the simulated machine, which paths show as `~`. */
	readonly homeDirectory: string;
	readonly interactionConfigurationSource: TerminalInteractionConfigurationSource;
	/** Whether terminals nobody shows keep their screens laid out, as a real terminal's would be. */
	readonly keepUnshownScreens: boolean;
	readonly platformEffects: ProjectedTerminalPlatformEffects;
	readonly preferredLocales: readonly string[];
	readonly scene: DemoSceneChoice;
	readonly shortcutBindingSource: ProjectedTerminalShortcutBindingSource;
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	readonly terminalColorsSource: ServerTerminalColorsSource;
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
	readonly fileSessionPort: FileSessionPort;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly subscribeAgentNavigation: WorkbenchAgentNavigationSubscription;
	readonly terminalSurfaceCapability: ProjectedTerminalSurfaceCapability;
	readonly workspaceLocationSource: WorkbenchWorkspaceLocationSource;
	dispose(): void;
	/** Sets the scene's Agents to work; the page calls it once the Workbench shows the Session. */
	start(): void;
}

/**
 * Builds the chosen scene's Session in memory and gives the Workbench the same ports a Server's
 * Session gives it, so the real Workbench and terminal surfaces run with no Server behind them.
 */
export function createDemoWorkbenchRuntime(
	options: DemoWorkbenchRuntimeOptions,
): DemoWorkbenchRuntime {
	const session = new DemoSession({
		homeDirectory: options.homeDirectory,
		keepUnshownScreens: options.keepUnshownScreens,
		locale: options.applicationLocaleSource,
		view: options.view,
	});
	const scene =
		options.scene.kind === 'swarm'
			? buildSwarm(session, options.homeDirectory, options.scene.agents)
			: buildChapterOne(session, options.homeDirectory);
	const projectWorkspaceRuntime = session.start((publication) =>
		viewDemoScene(publication, scene.view),
	);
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
		interactionConfigurationSource: options.interactionConfigurationSource,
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
	let started = false;
	let disposed = false;
	return {
		actionRuntime,
		agentNameSource: session.agentReports.names,
		agentObservationSource: session.agentReports.observations,
		authority,
		dispose: () => {
			if (disposed) return;
			disposed = true;
			presentationSnapshots.clear();
			runApplicationCleanup(
				[() => fileSessions.stop(), () => actionRuntime.dispose(), () => session.dispose()],
				'Demo Workbench runtime cleanup failed',
			);
		},
		fileSessionPort: fileSessions.port,
		projectWorkspaceRuntime,
		start: () => {
			if (started || disposed) return;
			started = true;
			scene.start();
		},
		subscribeAgentNavigation: session.subscribeAgentNavigation,
		terminalSurfaceCapability,
		workspaceLocationSource: session.locations,
	};
}
