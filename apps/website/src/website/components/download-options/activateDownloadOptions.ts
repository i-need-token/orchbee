import type { ActivationContext } from '../../activation';
import { visitorHandheld, visitorPlatform } from '../../release';

// Shows the platform choice of every set of download options on the page and opens it on the visitor's
// platform, or on the first platform when the visitor's is none of them; choosing a platform shows its desktop
// app alone. A visitor on a phone or a tablet sees the note that Orchbee runs on a computer, and no installer is
// the main one.
export function activateDownloadOptions({ document }: ActivationContext): void {
	const view = document.defaultView;
	if (view === null) return;
	const preferred = visitorPlatform(view.navigator.platform || view.navigator.userAgent);
	const handheld = visitorHandheld(view.navigator);
	for (const options of document.querySelectorAll<HTMLElement>('[data-download-options]')) {
		const choices = [
			...options.querySelectorAll<HTMLButtonElement>('button[data-download-choice]'),
		];
		const platforms = [...options.querySelectorAll<HTMLElement>('[data-download-platform]')];
		const choose = (chosen: string): void => {
			for (const choice of choices) {
				choice.setAttribute('aria-pressed', String(choice.dataset['downloadChoice'] === chosen));
			}
			for (const platform of platforms) {
				platform.hidden = platform.dataset['downloadPlatform'] !== chosen;
			}
		};
		for (const choice of choices) {
			choice.addEventListener('click', () => {
				choose(choice.dataset['downloadChoice'] ?? '');
			});
		}
		const opening =
			choices.find((choice) => choice.dataset['downloadChoice'] === preferred) ?? choices[0];
		if (opening === undefined) continue;
		choose(opening.dataset['downloadChoice'] ?? '');
		const row = options.querySelector<HTMLElement>('[data-download-choices]');
		if (row !== null) row.hidden = false;
		if (handheld) {
			const note = options.querySelector<HTMLElement>('[data-download-handheld]');
			if (note !== null) note.hidden = false;
			for (const installer of options.querySelectorAll<HTMLElement>('a[data-primary]')) {
				installer.removeAttribute('data-primary');
			}
		}
	}
}
