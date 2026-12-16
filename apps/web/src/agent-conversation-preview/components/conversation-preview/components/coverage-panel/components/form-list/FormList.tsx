import { useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationForm } from '../../../../../../../agent-conversation-policy';
import { FORM_LABELS, formGroups, LANDING_LABELS } from '../../utils/conversation-form-labels';
import styles from './FormList.module.css';

/** A way to see an example of a form, under its count. */
interface FormAction {
	readonly label: string;
	readonly run: () => void;
}

interface FormListProps {
	readonly forms: readonly { readonly form: ConversationForm; readonly count: number }[];
	readonly action: (form: ConversationForm) => FormAction | null;
}

/** The forms the view showed, how often each, under the component each belongs to. */
export function FormList({ action, forms }: FormListProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['root']}>
			{formGroups(forms).map((group) => (
				<section key={group.landing} className={styles['group']}>
					<h4 className={styles['heading']}>{intl.formatMessage(LANDING_LABELS[group.landing])}</h4>
					<ul className={styles['forms']}>
						{group.forms.map(({ count, form }) => {
							const way = action(form);
							return (
								<li
									key={form}
									className={styles['form']}
									data-unrecognized={form === 'unrecognized' || undefined}
								>
									<span className={styles['name']}>{intl.formatMessage(FORM_LABELS[form])}</span>
									<span className={styles['count']}>{intl.formatNumber(count)}</span>
									{way === null ? null : (
										<button className={styles['action']} type='button' onClick={way.run}>
											{way.label}
										</button>
									)}
								</li>
							);
						})}
					</ul>
				</section>
			))}
		</div>
	);
}
