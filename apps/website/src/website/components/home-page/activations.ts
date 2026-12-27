import type { Activation } from '../../activation';
import { activateHomeBar } from '../home-bar/activateHomeBar';
import { activateDemo } from './components/demo/activateDemo';
import { activateThemes } from './components/features/components/themes-picture/activateThemes';

// The parts of the home page that need script, in page order. A part's activation module lives beside
// its component and is added here.
export const homePageActivations: readonly Activation[] = [
	activateHomeBar,
	activateDemo,
	activateThemes,
];
