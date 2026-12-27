import { resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReleaseNotesVersion } from '@orchbee/release-notes';
import * as React from 'react';

import { loadReleaseNotes } from './loadReleaseNotes';

type ReleaseNotesReading =
	| { readonly kind: 'failed' | 'loading' }
	| { readonly kind: 'read'; readonly versions: readonly ReleaseNotesVersion[] };

/** What this build's versions changed, in the window's language, loaded once something shows it. */
export function useReleaseNotes(): ReleaseNotesReading {
	const locale = resolveOrchbeeLocale([useOrchbeeIntl().locale]);
	const [reading, setReading] = React.useState<ReleaseNotesReading>({ kind: 'loading' });
	React.useEffect(() => {
		let left = false;
		const settle = (next: ReleaseNotesReading): void => {
			if (!left) setReading(next);
		};
		void loadReleaseNotes(locale).then(
			(versions) => settle({ kind: 'read', versions }),
			() => settle({ kind: 'failed' }),
		);
		return () => {
			left = true;
		};
	}, [locale]);
	return reading;
}
