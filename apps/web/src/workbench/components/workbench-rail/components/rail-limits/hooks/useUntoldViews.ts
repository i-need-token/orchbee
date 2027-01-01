import * as React from 'react';

import { isUntold } from '../model/limit-accounts';
import type { AccountView } from '../types/account-view';

interface PartedViews {
	readonly told: readonly AccountView[];
	readonly untold: readonly AccountView[];
}

/**
 * Parts `views` in the accounts somebody was told of and those nobody was. One that a person asks there
 * stays among the latter with its answer, until the surface that shows them closes.
 */
export function useUntoldViews(views: readonly AccountView[]): PartedViews {
	const [asked, setAsked] = React.useState<readonly string[]>([]);
	const isHere = ({ account }: AccountView): boolean =>
		isUntold(account) || account.keys.some((key) => asked.includes(key));
	return {
		told: views.filter((view) => !isHere(view)),
		untold: views.filter(isHere).map((view) => {
			const { account, onAsk } = view;
			if (onAsk === undefined) return view;
			return {
				...view,
				onAsk: () => {
					setAsked((before) => [...before, ...account.keys]);
					onAsk();
				},
			};
		}),
	};
}
