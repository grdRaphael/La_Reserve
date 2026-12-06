/**
 * Les sons générés (pop, fwoosh, fanfare) ont été retirés le 06/12 : jugés « désastreux ».
 * S'ils reviennent, ce sera avec de vrais sons choisis et un réglage pour les couper.
 */

/** Petite vibration là où elle existe (Android). L'iPhone ne la permet pas aux apps web. */
export function vibrate(ms = 12) {
  if ('vibrate' in navigator) navigator.vibrate(ms)
}
