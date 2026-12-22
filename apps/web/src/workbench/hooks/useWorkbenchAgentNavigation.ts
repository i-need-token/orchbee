import type { ActionExecution } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchActiveLocation } from '../../project-workspace';
import {
	INITIAL_WORKBENCH_AGENT_NAVIGATION_STATE,
	resolveWorkbenchAgentNavigationProjection,
	transitionWorkbenchAgentNavigation,
	type WorkbenchAgentNavigationCommand,
	type WorkbenchAgentNavigationEvent,
	type WorkbenchAgentNavigationState,
} from '../model/workbench-agent-navigation';
import type { WorkbenchAgentNavigationInput } from '../model/project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAgentSource } from '../types/workbench-agent-observation';
import { useAgentSnapshot } from './useAgentSnapshot';

interface UseWorkbenchAgentNavigationOptions {
	readonly activeLocation: WorkbenchActiveLocation;
	readonly announceUnavailable: () => void;
	readonly invokeAgentNavigation: (input: WorkbenchAgentNavigationInput) => ActionExecution;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly requestTerminalFocus: () => boolean;
	readonly source: WorkbenchAgentSource | undefined;
}

/**
 * Goes to an Agent's terminal and hands it the keys once it shows. `start` runs the Action where a
 * caller holds it prepared already, as Search does; otherwise the Workbench invokes it.
 */
export function useWorkbenchAgentNavigation({
	activeLocation,
	announceUnavailable,
	invokeAgentNavigation,
	projectWorkspaceRuntime,
	requestTerminalFocus,
	source,
}: UseWorkbenchAgentNavigationOptions): (
	input: WorkbenchAgentNavigationInput,
	start?: () => ActionExecution,
) => void {
	const snapshot = useAgentSnapshot(source);
	const modelReference = React.useRef<WorkbenchAgentNavigationState>(
		INITIAL_WORKBENCH_AGENT_NAVIGATION_STATE,
	);
	// Only a navigation that waits for its terminal to show watches the topology and the Area the keys
	// act on, so a Tab switch with none waiting does not render the Workbench again.
	const readWaitingTopologyRevision = (): string | null =>
		modelReference.current.kind === 'waiting'
			? projectWorkspaceRuntime.getTerminalTopologyRevision()
			: null;
	const terminalTopologyRevision = React.useSyncExternalStore(
		projectWorkspaceRuntime.subscribeTerminalTopology,
		readWaitingTopologyRevision,
		readWaitingTopologyRevision,
	);
	const readWaitingKeysArea = (): string | null =>
		modelReference.current.kind === 'waiting' ? projectWorkspaceRuntime.getFocusedArea() : null;
	const keysArea = React.useSyncExternalStore(
		projectWorkspaceRuntime.subscribeClientView,
		readWaitingKeysArea,
		readWaitingKeysArea,
	);
	const requestSequenceReference = React.useRef(0);
	// The caller's own start for the request being made, which its invoke command runs at once.
	const startReference = React.useRef<(() => ActionExecution) | null>(null);
	const applyEventReference = React.useRef<(event: WorkbenchAgentNavigationEvent) => void>(
		() => undefined,
	);

	const executeCommand = useMemoizedFn((command: WorkbenchAgentNavigationCommand): void => {
		if (command.kind === 'request-terminal-focus') {
			requestTerminalFocus();
			return;
		}
		if (command.kind === 'announce-unavailable') {
			announceUnavailable();
			return;
		}
		const start = startReference.current;
		startReference.current = null;
		let execution: ActionExecution;
		try {
			execution = start === null ? invokeAgentNavigation(command.input) : start();
		} catch {
			applyEventReference.current({
				kind: 'action-settled',
				outcome: 'rejected',
				requestId: command.requestId,
			});
			return;
		}
		void execution.completion.then(
			(result) =>
				applyEventReference.current({
					kind: 'action-settled',
					outcome:
						result.kind === 'completed' || result.kind === 'unchanged' ? 'accepted' : 'rejected',
					requestId: command.requestId,
				}),
			() =>
				applyEventReference.current({
					kind: 'action-settled',
					outcome: 'rejected',
					requestId: command.requestId,
				}),
		);
	});
	const applyEvent = useMemoizedFn((event: WorkbenchAgentNavigationEvent): void => {
		const transition = transitionWorkbenchAgentNavigation(modelReference.current, event);
		modelReference.current = transition.state;
		for (const command of transition.commands) executeCommand(command);
	});
	applyEventReference.current = applyEvent;
	const observeProjection = useMemoizedFn((): void => {
		const state = modelReference.current;
		if (state.kind !== 'waiting') return;
		applyEvent({
			activeLocation,
			kind: 'projection-observed',
			projection: resolveWorkbenchAgentNavigationProjection(
				state.input,
				source?.getSnapshot() ?? snapshot,
				projectWorkspaceRuntime,
			),
		});
	});

	React.useEffect(() => {
		applyEvent({ kind: 'mount' });
		return () => applyEvent({ kind: 'dispose' });
	}, [applyEvent]);
	React.useLayoutEffect(() => {
		observeProjection();
	}, [activeLocation, keysArea, observeProjection, snapshot, terminalTopologyRevision]);

	return useMemoizedFn(
		(input: WorkbenchAgentNavigationInput, start?: () => ActionExecution): void => {
			requestSequenceReference.current += 1;
			startReference.current = start ?? null;
			applyEvent({
				input,
				kind: 'navigate',
				originLocation: activeLocation,
				requestId: requestSequenceReference.current,
			});
			startReference.current = null;
			observeProjection();
		},
	);
}
