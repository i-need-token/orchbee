import { createTypedActionRuntime, type ActionRuntime, type ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import {
	PROJECTED_TERMINAL_ACTION_IDS,
	registerProjectedTerminalQuotaResumeActions,
	type ProjectedTerminalActionCatalog,
} from '../../projected-terminal-actions';
import type {
	ProjectedTerminalQuotaResume,
	ProjectedTerminalQuotaResumeSource,
	SeenQuotaNotice,
} from '../contexts/projected-terminal-surface-capability';

/** How long a request that was not applied is told, as long as the TUI tells it. */
const FAILURE_MILLISECONDS = 4_000;
/**
 * How long the control takes no press once it has turned into its opposite: the second click of a
 * double click was made on what stood there before.
 */
const TURNED_MILLISECONDS = 500;

interface ProjectedTerminalQuotaResumeOptions {
	readonly actionRuntime: ActionRuntime | undefined;
	readonly actionScope: ActionScope | undefined;
	/** The terminal runs, and this window is the one that types into it. */
	readonly controls: boolean;
	readonly presentationId: TerminalPresentationId;
	readonly source: ProjectedTerminalQuotaResumeSource | undefined;
}

export interface ProjectedTerminalQuotaResumeView {
	/** What this window can ask for now; null where it only tells. */
	readonly choice: 'ask' | 'call-off' | null;
	/** The last request was not applied, a few seconds ago, and nothing has changed since. */
	readonly failed: boolean;
	readonly resume: ProjectedTerminalQuotaResume;
	choose(): void;
	hide(): void;
}

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * The usage-limit notice the terminal's Agent stopped at, for the line about it, and the two Actions
 * that change what follows it, which stay reachable after a person closed the line. Null while there
 * is no notice, or its line is closed.
 */
export function useProjectedTerminalQuotaResume({
	actionRuntime,
	actionScope,
	controls,
	presentationId,
	source,
}: ProjectedTerminalQuotaResumeOptions): ProjectedTerminalQuotaResumeView | null {
	const read = (): ProjectedTerminalQuotaResume | null =>
		source?.getSnapshot(presentationId) ?? null;
	const resume = React.useSyncExternalStore(source?.subscribe ?? subscribeToNothing, read);
	/** What the terminal showed when a request was not applied. */
	const [failedOver, setFailedOver] = React.useState<ProjectedTerminalQuotaResume | null>(null);
	React.useEffect(() => {
		if (failedOver === null) return undefined;
		const told = setTimeout(() => setFailedOver(null), FAILURE_MILLISECONDS);
		return () => clearTimeout(told);
	}, [failedOver]);
	const choice = controls ? offeredChoice(resume) : null;
	const notice = resume?.notice ?? null;
	const terminal = resume?.terminal ?? null;
	const control = React.useRef({ choice, notice, turnedAt: Number.NEGATIVE_INFINITY });
	React.useLayoutEffect(() => {
		const before = control.current;
		const turned =
			before.notice === notice &&
			before.choice !== null &&
			choice !== null &&
			before.choice !== choice;
		control.current = { choice, notice, turnedAt: turned ? performance.now() : before.turnedAt };
	}, [choice, notice]);
	const choiceNow = useMemoizedFn((seen: SeenQuotaNotice) => {
		const current = read();
		return controls && current?.notice === seen.notice && current.terminal === seen.terminal
			? offeredChoice(current)
			: null;
	});
	const chooseNow = useMemoizedFn(
		async (seen: SeenQuotaNotice, accepted: boolean): Promise<boolean> => {
			if (source === undefined) return false;
			const before = read();
			setFailedOver(null);
			const applied = await source.choose(presentationId, seen, accepted);
			// What changed meanwhile tells more than an answer that was lost.
			if (!applied && read() === before) setFailedOver(before);
			return applied;
		},
	);
	// One typed runtime registers and executes: the runtime refuses an Action another one registered.
	const actions = React.useMemo(
		() =>
			actionRuntime === undefined
				? undefined
				: createTypedActionRuntime<ProjectedTerminalActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	// Each notice has registrations of its own, so an entry that Search prepared for one is stale at
	// the next.
	React.useEffect(() => {
		if (actions === undefined || actionScope === undefined) return;
		if (notice === null || terminal === null) return;
		const seen: SeenQuotaNotice = { notice, terminal };
		const registrations = registerProjectedTerminalQuotaResumeActions(actions, actionScope, {
			get choice() {
				return choiceNow(seen);
			},
			choose: (accepted) => chooseNow(seen, accepted),
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionScope, actions, choiceNow, chooseNow, notice, terminal]);

	if (resume === null || resume.hidden) return null;
	return {
		choice: actions === undefined || actionScope === undefined ? null : choice,
		choose: () => {
			if (choice === null || actions === undefined || actionScope === undefined) return;
			if (performance.now() - control.current.turnedAt < TURNED_MILLISECONDS) return;
			actions.execute(
				choice === 'ask'
					? PROJECTED_TERMINAL_ACTION_IDS.quotaResumeAsk
					: PROJECTED_TERMINAL_ACTION_IDS.quotaResumeCallOff,
				undefined,
				{ scope: actionScope, source: 'button' },
			);
		},
		failed: failedOver === resume,
		hide: () => source?.hide(presentationId, resume.notice),
		resume,
	};
}

function offeredChoice(resume: ProjectedTerminalQuotaResume | null): 'ask' | 'call-off' | null {
	if (resume === null) return null;
	if (resume.phase === 'waiting' || resume.phase === 'held') return 'call-off';
	return resume.at === null ? null : 'ask';
}
