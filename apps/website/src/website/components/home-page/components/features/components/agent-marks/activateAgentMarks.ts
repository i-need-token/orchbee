import type { ActivationContext } from '../../../../../../activation';

// Shows the marks of all Agents once a visitor presses the last item of the marks, and the first ones
// alone again once they press it a second time.
export function activateAgentMarks({ document }: ActivationContext): void {
	const marks = document.querySelector<HTMLElement>('[data-agent-marks]');
	const button = marks?.querySelector<HTMLButtonElement>('button[aria-expanded]');
	if (!marks || !button) return;

	const others = marks.querySelectorAll<HTMLElement>('li[hidden]');
	button.disabled = false;
	button.addEventListener('click', () => {
		const expanded = button.getAttribute('aria-expanded') !== 'true';
		button.setAttribute('aria-expanded', String(expanded));
		for (const other of others) other.hidden = !expanded;
		// Without the rows over it the button may stand above what the window shows.
		if (!expanded) button.scrollIntoView({ block: 'nearest', behavior: 'instant' });
	});
}
