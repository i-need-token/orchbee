import { z } from 'zod';

import { mayNavigate } from './mayNavigate';
import type { PageFrame } from './page-files';

/**
 * The protocol domains a debug connection's program uses on its page: the page's documents, scripts,
 * styles, input, network, emulation and diagnostics. The others reach past the page, to the storage
 * of every site in its partition, the browser, or this computer.
 */
const PAGE_DOMAINS = new Set([
	'Accessibility',
	'Animation',
	'Audits',
	'Autofill',
	'CSS',
	'Console',
	'DOM',
	'DOMDebugger',
	'DOMSnapshot',
	'Debugger',
	'DeviceAccess',
	'DeviceOrientation',
	'Emulation',
	'EventBreakpoints',
	'FedCm',
	'Fetch',
	'HeapProfiler',
	'IO',
	'Input',
	'Inspector',
	'LayerTree',
	'Log',
	'Media',
	'Network',
	'Overlay',
	'Page',
	'Performance',
	'PerformanceTimeline',
	'Preload',
	'Profiler',
	'Runtime',
	'Schema',
	'Security',
	'WebAudio',
	'WebAuthn',
]);

const PAST_THE_PAGE = 'it reaches past this page';
const UPLOADS = 'Agents upload no files';
const PERSON_ONLY = 'only a person answers it';
const CLOSES = 'a page closes through orchbee content close';
/** Composition input reaches whatever holds the window's keyboard, which may be Orchbee's own. */
const KEYBOARD = 'keyboard input reaches the page as keys or inserted text';

/** Commands of the page's domains that reach past it all the same, with why. */
const REFUSED_COMMANDS = new Map<string, string>([
	['DOM.setFileInputFiles', UPLOADS],
	['Input.imeSetComposition', KEYBOARD],
	['Network.clearBrowserCache', PAST_THE_PAGE],
	['Network.clearBrowserCookies', PAST_THE_PAGE],
	['Network.deleteCookies', PAST_THE_PAGE],
	['Network.getAllCookies', PAST_THE_PAGE],
	['Network.loadNetworkResource', PAST_THE_PAGE],
	['Network.setCookie', PAST_THE_PAGE],
	['Network.setCookieControls', PAST_THE_PAGE],
	['Network.setCookies', PAST_THE_PAGE],
	['Page.close', CLOSES],
	['Page.crash', PAST_THE_PAGE],
	['Page.setDownloadBehavior', PAST_THE_PAGE],
	['Page.setRPHRegistrationMode', PAST_THE_PAGE],
	['Page.setSPCTransactionMode', PAST_THE_PAGE],
	['Security.handleCertificateError', PERSON_ONLY],
	['Security.setIgnoreCertificateErrors', PERSON_ONLY],
	['Security.setOverrideCertificateErrors', PERSON_ONLY],
]);

/** The `Target` commands a page's session takes: its own frames and workers, and itself. */
const PAGE_TARGET_COMMANDS = new Set([
	'Target.detachFromTarget',
	'Target.getTargetInfo',
	'Target.setAutoAttach',
]);

const ContinueSchema = z.object({ url: z.string().optional() });
const CookiesSchema = z.object({ urls: z.unknown().optional() });
const DragSchema = z.object({
	data: z.object({ files: z.array(z.unknown()).optional() }).optional(),
});
const NavigateSchema = z.object({ frameId: z.string().optional(), url: z.string() });
const AuthSchema = z.object({ authChallengeResponse: z.object({ response: z.string() }) });
const AutoAttachSchema = z.object({ flatten: z.boolean().optional() });

/**
 * Why a debug connection refuses to run `method` with `params` on the sessions of the page of
 * `mainFrame`, or null when the page runs it: what reaches the storage of other sites, other targets,
 * the browser, or what only a person answers, stays out, and so do this computer's files, except
 * those a page that shows one goes to.
 */
export function relayRefusal(
	method: string,
	params: Readonly<Record<string, unknown>>,
	mainFrame: PageFrame,
): string | null {
	const domain = method.slice(0, Math.max(0, method.indexOf('.')));
	if (method === 'Target.closeTarget') return CLOSES;
	if (domain === 'Target') {
		if (!PAGE_TARGET_COMMANDS.has(method)) return PAST_THE_PAGE;
		// The relay speaks only the flat protocol, sessions named on each message.
		const autoAttach = AutoAttachSchema.safeParse(params);
		if (method === 'Target.setAutoAttach' && autoAttach.data?.flatten !== true) {
			return 'the relay only attaches flat sessions';
		}
		return null;
	}
	if (!PAGE_DOMAINS.has(domain)) return PAST_THE_PAGE;
	const refused = REFUSED_COMMANDS.get(method);
	if (refused !== undefined) return refused;
	switch (method) {
		case 'Network.getCookies':
			// Without addresses it reads the cookies of the page's own frames.
			return CookiesSchema.safeParse(params).data?.urls === undefined ? null : PAST_THE_PAGE;
		case 'Input.dispatchDragEvent':
			return (DragSchema.safeParse(params).data?.data?.files?.length ?? 0) > 0 ? UPLOADS : null;
		case 'Page.navigate': {
			const navigation = NavigateSchema.safeParse(params);
			if (!navigation.success) return null;
			return mayNavigate(navigation.data.url, navigation.data.frameId === undefined, mainFrame)
				? null
				: PAST_THE_PAGE;
		}
		case 'Fetch.continueRequest': {
			// Chromium asks nobody about an address given in the request's place, such as a file's.
			const url = ContinueSchema.safeParse(params).data?.url;
			return url === undefined || /^https?:\/\//iu.test(url) ? null : PAST_THE_PAGE;
		}
		case 'Fetch.continueWithAuth':
			return AuthSchema.safeParse(params).data?.authChallengeResponse.response ===
				'ProvideCredentials'
				? PERSON_ONLY
				: null;
		default:
			return null;
	}
}
