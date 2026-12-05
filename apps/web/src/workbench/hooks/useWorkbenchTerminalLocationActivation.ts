import type { ActionExecution } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchActiveLocation } from '../../project-workspace';
import {
	INITIAL_WORKBENCH_TERMINAL_LOCATION_ACTIVATION_STATE,
	transitionWorkbenchTerminalLocationActivation,
	type WorkbenchTerminalLocationActivationCommand,
	type WorkbenchTerminalLocationActivationEvent,
	type WorkbenchTerminalLocationActivationOrigin,
	type WorkbenchTerminalLocationActivationState,
} from '../model/workbench-terminal-location-activation';

interface UseWorkbenchTerminalLocationActivationOptions {
	readonly activeLocation: WorkbenchActiveLocation;
	readonly invokeLocationActivation: (
		targetLocation: WorkbenchActiveLocation,
		source: 'button' | 'keyboard' | 'pointer',
	) => ActionExecution;
	readonly requestTerminalFocus: (targetLocation: WorkbenchActiveLocation) => boolean;
	readonly terminalTargetAvailable: boolean;
}

/**
 * Makes a location current and, for a click or a key, hands its terminal the keys once it shows.
 * `start` runs the Action where a caller holds it prepared already, as Search does; otherwise the
 * Workbench invokes it.
 */
export function useWorkbenchTerminalLocationActivation({
	activeLocation,
	invokeLocationActivation,
	requestTerminalFocus,
	terminalTargetAvailable,
}: UseWorkbenchTerminalLocationActivationOptions): (
	targetLocation: WorkbenchActiveLocation,
	origin: WorkbenchTerminalLocationActivationOrigin,
	start?: () => ActionExecution,
) => void {
	const modelReference = React.useRef<WorkbenchTerminalLocationActivationState>(
		INITIAL_WORKBENCH_TERMINAL_LOCATION_ACTIVATION_STATE,
	);
	const requestSequenceReference = React.useRef(0);
	// The caller's own start for the request being made, which its invoke command runs at once.
	const startReference = React.useRef<(() => ActionExecution) | null>(null);
	const applyEventReference = React.useRef<
		(event: WorkbenchTerminalLocationActivationEvent) => void
	>(() => undefined);

	const executeCommand = useMemoizedFn(
		(command: WorkbenchTerminalLocationActivationCommand): void => {
			if (command.kind === 'request-terminal-focus') {
				requestTerminalFocus(command.targetLocation);
				return;
			}
			const start = startReference.current;
			startReference.current = null;
			let execution: ActionExecution;
			try {
				execution =
					start === null
						? invokeLocationActivation(command.targetLocation, command.source)
						: start();
			} catch {
				applyEventReference.current({
					kind: 'activation-settled',
					outcome: 'rejected',
					requestId: command.requestId,
				});
				return;
			}
			void execution.completion.then(
				(result) =>
					applyEventReference.current({
						kind: 'activation-settled',
						outcome:
							result.kind === 'completed' || result.kind === 'unchanged' ? 'accepted' : 'rejected',
						requestId: command.requestId,
					}),
				() =>
					applyEventReference.current({
						kind: 'activation-settled',
						outcome: 'rejected',
						requestId: command.requestId,
					}),
			);
		},
	);
	const applyEvent = useMemoizedFn((event: WorkbenchTerminalLocationActivationEvent): void => {
		const transition = transitionWorkbenchTerminalLocationActivation(modelReference.current, event);
		modelReference.current = transition.state;
		for (const command of transition.commands) executeCommand(command);
	});
	applyEventReference.current = applyEvent;
	const observeProjection = useMemoizedFn((): void => {
		applyEvent({
			activeLocation,
			kind: 'projection-observed',
			terminalTargetAvailable,
		});
	});

	React.useEffect(() => {
		applyEvent({ kind: 'mount' });
		observeProjection();
		return () => applyEvent({ kind: 'dispose' });
	}, [applyEvent, observeProjection]);
	React.useLayoutEffect(
		() => observeProjection(),
		[activeLocation, observeProjection, terminalTargetAvailable],
	);

	return useMemoizedFn(
		(
			targetLocation: WorkbenchActiveLocation,
			origin: WorkbenchTerminalLocationActivationOrigin,
			start?: () => ActionExecution,
		): void => {
			requestSequenceReference.current += 1;
			startReference.current = start ?? null;
			applyEvent({
				kind: 'activate',
				origin,
				originLocation: activeLocation,
				requestId: requestSequenceReference.current,
				targetLocation,
			});
			startReference.current = null;
			observeProjection();
		},
	);
}
