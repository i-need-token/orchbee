import { useLayoutEffect } from 'react';

import type { ConversationDisclosure } from '../../../ConversationDisclosure';
import type { ConversationViewport } from '../../../ConversationViewport';

const NOTHING: ReadonlySet<string> = new Set();

/**
 * Keeps open what a person reads while the list does not follow the latest: the rows in sight that
 * are open only by default, such as a group of steps under way or a turn's process, stay open as the
 * turn goes on, and fold where they would once out of sight or once the list follows the end again.
 * It looks again each time the list scrolls and each time the view draws, before what comes next,
 * once the list is laid out: until then nothing is in sight, and what a view before it kept open
 * stays open.
 */
export function useAutoOpenHolds(
	disclosure: ConversationDisclosure,
	viewport: ConversationViewport,
): void {
	useLayoutEffect(() => {
		const update = (): void => {
			if (viewport.screen === 0) return;
			if (viewport.followsEnd) {
				disclosure.release(NOTHING);
				return;
			}
			const kept = new Set<string>();
			for (const row of viewport.inSight()) {
				const scope = row.turn ?? row.key;
				for (const key of row.autoOpen) {
					disclosure.hold(scope, key);
					kept.add(key);
				}
			}
			disclosure.release(kept);
		};
		update();
		return viewport.subscribe(update);
	});
}
