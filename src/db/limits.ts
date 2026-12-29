/** The only table of the notebook. */
export const TABLE = 'letters';

/**
 * Longest text accepted, in UTF-8 bytes: 10 rows of squares.
 * SQLite itself would take 985 before spilling to other pages. This limit is lower so that the page still has blank
 * space for the notes that come later: without it, SQLite would pack the page and clean the leftovers by itself.
 */
export const TEXT_LIMIT = 320;

/**
 * Longest note, in bytes: three rows of squares. With the longest letter, three notes like this
 * still fit in blank space even if none fits in the letter's place, so SQLite never packs the page during the story.
 */
export const NOTE_LIMIT = 96;
