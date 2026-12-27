import { collectReleaseNotesWords } from './collectReleaseNotesWords';

export const releaseNotesWords = collectReleaseNotesWords(
	import.meta.webpackContext('../versions', { recursive: true, regExp: /\/ja-JP\.json$/u }),
);
