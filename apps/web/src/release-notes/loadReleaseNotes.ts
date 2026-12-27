import type { OrchbeeLocale } from '@orchbee/i18n';
import {
	readReleaseNotes,
	RELEASE_NOTES_SCHEMA_VERSION,
	type ReleaseNotesVersion,
} from '@orchbee/release-notes';

/** Each language's words, a chunk of its own, so a window loads only its own beside the English. */
const WORDS: Readonly<Record<OrchbeeLocale, () => Promise<unknown>>> = {
	'en-US': async () => (await import('@orchbee/release-notes/locales/en-US')).releaseNotesWords,
	'zh-CN': async () => (await import('@orchbee/release-notes/locales/zh-CN')).releaseNotesWords,
	'zh-TW': async () => (await import('@orchbee/release-notes/locales/zh-TW')).releaseNotesWords,
	'ja-JP': async () => (await import('@orchbee/release-notes/locales/ja-JP')).releaseNotesWords,
	'ko-KR': async () => (await import('@orchbee/release-notes/locales/ko-KR')).releaseNotesWords,
	'de-DE': async () => (await import('@orchbee/release-notes/locales/de-DE')).releaseNotesWords,
	'es-ES': async () => (await import('@orchbee/release-notes/locales/es-ES')).releaseNotesWords,
	'fr-FR': async () => (await import('@orchbee/release-notes/locales/fr-FR')).releaseNotesWords,
	'pt-BR': async () => (await import('@orchbee/release-notes/locales/pt-BR')).releaseNotesWords,
	'pt-PT': async () => (await import('@orchbee/release-notes/locales/pt-PT')).releaseNotesWords,
};

/**
 * What the version of this build and those before it changed, newest first, in `locale` where an
 * entry has it and in English where it has not.
 */
export async function loadReleaseNotes(
	locale: OrchbeeLocale,
): Promise<readonly ReleaseNotesVersion[]> {
	const [{ releaseNotesVersions }, english, own] = await Promise.all([
		import('@orchbee/release-notes/versions'),
		WORDS['en-US'](),
		WORDS[locale]().catch(() => undefined),
	]);
	return readReleaseNotes(
		{
			schemaVersion: RELEASE_NOTES_SCHEMA_VERSION,
			versions: releaseNotesVersions,
			words: { [locale]: own, 'en-US': english },
		},
		locale,
	);
}
