import { createContext } from 'react';

import type { OpenPopups } from '../OpenPopups';

/** What the popups below it are counted in while they are open; null where nothing asks for that. */
export const OpenPopupsContext = createContext<OpenPopups | null>(null);
