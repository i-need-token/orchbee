/**
 * The surface a tree stands on, whose color its sticky rows and a row held by a reordering drag paint
 * so that the rows beneath them stay out of sight: the window's ground, whose tint the File Bar
 * brings with it where it opens over the layout; a sheet, as a Panel's and the docked File Bar's; or
 * a popup.
 */
export type VirtualTreeSurface = 'ground' | 'sheet' | 'popup';
