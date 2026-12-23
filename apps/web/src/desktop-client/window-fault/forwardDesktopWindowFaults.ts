import {
	DESKTOP_WINDOW_FAULT_WINDOW_MESSAGE,
	DESKTOP_WINDOW_RESIZE_LOOP_WINDOW_MESSAGE,
	DesktopWindowFaultErrorClassSchema,
	type DesktopWindowFaultErrorClass,
	type DesktopWindowFaultSite,
} from '@orchbee/desktop-client-protocol';

import { ContainedClientFault } from '../../workbench-client';
import { countResizeLoops } from './countResizeLoops';

function siteOf(fault: unknown, uncontained: DesktopWindowFaultSite): DesktopWindowFaultSite {
	if (!(fault instanceof ContainedClientFault)) return uncontained;
	// Every site the window contains a fault to is one Main records.
	const site: DesktopWindowFaultSite = fault.site;
	return site;
}

function errorClassOf(fault: unknown): DesktopWindowFaultErrorClass {
	if (fault === null || fault === undefined) return 'none';
	if (!(fault instanceof Error)) return 'non-error';
	try {
		const errorClass = DesktopWindowFaultErrorClassSchema.safeParse(fault.constructor.name);
		// The lowercase tokens name no constructor: a page class named like one is another class.
		return errorClass.success && /^[A-Z]/u.test(errorClass.data) ? errorClass.data : 'other-error';
	} catch {
		// A value whose own getters throw keeps the generic class.
		return 'other-error';
	}
}

/**
 * Tells Main, through the preload, the site of every fault this document contained or let escape,
 * and the class of an uncaught error, so they last in the daily diagnostic log beyond the developer
 * console. Contained faults arrive as the error events `reportError` dispatches; only closed tokens
 * are sent, never a message or stack. The browser's "ResizeObserver loop" notice arrives as an error
 * event too, up to one a frame, and is counted instead.
 */
export function forwardDesktopWindowFaults(targetWindow: Window): void {
	const send = (message: Readonly<Record<string, unknown>>): void => {
		try {
			targetWindow.postMessage(message, targetWindow.location.origin);
		} catch {
			// Forwarding never adds a fault of its own.
		}
	};
	const post = (site: DesktopWindowFaultSite, errorClass?: DesktopWindowFaultErrorClass): void => {
		send({
			...(errorClass === undefined ? {} : { errorClass }),
			site,
			type: DESKTOP_WINDOW_FAULT_WINDOW_MESSAGE,
		});
	};
	const countResizeNotice = countResizeLoops(targetWindow, (loop) => {
		send({ loop, type: DESKTOP_WINDOW_RESIZE_LOOP_WINDOW_MESSAGE });
	});
	targetWindow.addEventListener('error', (event) => {
		if (!(event instanceof ErrorEvent)) return;
		if (event.message.startsWith('ResizeObserver loop')) {
			countResizeNotice();
			return;
		}
		const site = siteOf(event.error, 'uncaught-error');
		if (site === 'uncaught-error') post(site, errorClassOf(event.error));
		else post(site);
	});
	targetWindow.addEventListener('unhandledrejection', (event) => {
		post(siteOf(event.reason, 'unhandled-rejection'));
	});
}
