// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WorkbenchNotificationQueue } from '../model/WorkbenchNotificationQueue';
import { WorkbenchNotificationCards } from '../WorkbenchNotificationCards';

afterEach(cleanup);

/** The cards beside a button that has the focus before one of them does. */
function renderCards() {
	const queue = new WorkbenchNotificationQueue();
	const returnFocus = vi.fn<() => void>();
	render(
		<OrchbeeI18nProvider locale='en-US'>
			<button type='button'>Elsewhere</button>
			<WorkbenchNotificationCards isCovered={() => false} queue={queue} returnFocus={returnFocus} />
		</OrchbeeI18nProvider>,
	);
	const elsewhere = screen.getByText<HTMLButtonElement>('Elsewhere');
	elsewhere.focus();
	/** Shows a card, and what has the focus once what asked hears the answer. */
	const ask = (button: string): Promise<Element | null> => {
		let heard: Promise<Element | null> = Promise.resolve(null);
		act(() => {
			heard = queue
				.notify({ buttons: [button], message: `${button}?`, severity: 'info' })
				.then(() => document.activeElement);
		});
		return heard;
	};
	const press = (button: string): void => {
		const element = screen.getByText(button);
		element.focus();
		fireEvent.click(element);
	};
	return { ask, elsewhere, press, returnFocus };
}

describe('WorkbenchNotificationCards', () => {
	it('gives the keys back to what had them before what asked hears the answer', async () => {
		const { ask, elsewhere, press, returnFocus } = renderCards();
		const heard = ask('Open');
		press('Open');
		expect(await heard).toBe(elsewhere);
		expect(returnFocus).not.toHaveBeenCalled();
	});

	it('moves the focus to a card that stays, and gives it back once the last one leaves', async () => {
		const { ask, elsewhere, press } = renderCards();
		const first = ask('First');
		const second = ask('Second');
		press('Second');
		const left = screen.getByText('First?').closest('[role="status"]');
		expect(await second).toBe(left);
		fireEvent.keyDown(left ?? elsewhere, { key: 'Escape' });
		expect(await first).toBe(elsewhere);
	});

	it('gives the keys to what shows in front where what had them takes them no more', async () => {
		const { ask, elsewhere, press, returnFocus } = renderCards();
		const heard = ask('Open');
		screen.getByText('Open').focus();
		elsewhere.disabled = true;
		press('Open');
		await heard;
		expect(returnFocus).toHaveBeenCalledOnce();
	});
});
