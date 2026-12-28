import { pictures as enUS } from './pictures/en-us';
import { pictures as zhCN } from './pictures/zh-cn';

export type ClientPictureName = keyof typeof enUS;

interface ClientPicture {
	/** A whole window across the page, a part of one over a card's width, or one of its own cards. */
	readonly shape: 'window' | 'part' | 'card';
	/** The light theme the client wears in it, where that is not its default one. The card around it takes
	 * a lighter shade of that theme's ground. */
	readonly theme?: string;
	/** Whether the window goes on above the picture, which then comes out of the card's ground. */
	readonly goesOn?: true;
	/** Whether what it is about stands at its right end, which a narrow page then keeps of it. */
	readonly fromEnd?: true;
	readonly width: number;
	readonly height: number;
}

const PART = { shape: 'part', width: 746, height: 511 } as const;
const CARD = { shape: 'card', goesOn: true, width: 508, height: 450 } as const;

/** What each screenshot of the client shows of its window, in the window's own pixels. A file holds two
 * of its pixels for each of them. */
export const CLIENT_PICTURES: Readonly<Record<ClientPictureName, ClientPicture>> = {
	conversation: { shape: 'window', width: 1360, height: 830 },
	plan: CARD,
	question: CARD,
	model: CARD,
	worktrees: { ...PART, theme: 'mint', goesOn: true, fromEnd: true },
	commands: { ...PART, theme: 'sky' },
	search: { ...PART, theme: 'blush', goesOn: true, width: 766, height: 525 },
	tabs: { ...PART, theme: 'peach', goesOn: true, fromEnd: true, width: 802, height: 549 },
	review: { ...PART, theme: 'lilac' },
	ports: { ...PART, theme: 'sage', goesOn: true },
	machines: { ...PART, theme: 'mist', goesOn: true },
	graph: { ...PART, theme: 'snow', goesOn: true },
};

/** The languages the client was photographed in. A page in another one shows it in English. */
const TAKEN: Readonly<Record<string, typeof enUS>> = { 'en-US': enUS, 'zh-CN': zhCN };

export function clientPictureFile(name: ClientPictureName, locale: string): string {
	return (TAKEN[locale] ?? enUS)[name];
}
