const TEXT_ENTRY =
  "input:not([type='range']):not([type='checkbox']):not([type='radio']):not([type='button']):not([type='submit']):not([type='reset']), textarea, select, [contenteditable]:not([contenteditable='false'])";

/** True when the event target is somewhere the user types: shortcuts must leave those keys alone. */
export const inTextEntry = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest(TEXT_ENTRY) !== null);
