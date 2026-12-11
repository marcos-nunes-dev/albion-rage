// A moment of the fight as its clock: minutes and seconds from its start ("3:07"). One format for the analysis'
// notes, the AI document and the link's picture.

/** "3:07": `seconds` from the fight's start (a moment before it reads 0:00 seconds, never "-0:05"). */
export const fightClock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.max(0, Math.floor(seconds % 60))).padStart(2, '0')}`
