import { resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReleaseNotesVersion } from '@orchbee/release-notes';
import * as React from 'react';

import { readUpdateNotes } from './readUpdateNotes';

/** Where a host hands on the notes published with the version it offers. */
interface UpdateNotesSource {
	readonly getNotes?: (() => string | null) | undefined;
	readonly subscribe: (listener: () => void) => () => void;
}

const NO_NOTES = (): null => null;
const NO_SUBSCRIPTION = (): (() => void) => () => undefined;

/**
 * What the update from `running` to `offered` brings, newest first and in the window's language;
 * empty while nothing is offered and where the host has no notes of it.
 */
export function useUpdateNotes(
	source: UpdateNotesSource | undefined,
	running: string | null | undefined,
	offered: string | undefined,
): readonly ReleaseNotesVersion[] {
	const locale = resolveOrchbeeLocale([useOrchbeeIntl().locale]);
	const readNotes = source?.getNotes ?? NO_NOTES;
	const text = React.useSyncExternalStore(
		source?.subscribe ?? NO_SUBSCRIPTION,
		readNotes,
		readNotes,
	);
	return React.useMemo(
		() =>
			text === null || !running || offered === undefined
				? []
				: readUpdateNotes(text, { offered, running }, locale),
		[locale, offered, running, text],
	);
}
