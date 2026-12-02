// Portuguese → English: analysis texts (see ../index.ts).

export const ANALYSIS: Record<string, string> = {}

/**
 * Sentences the analysis builds from parts (numbers, names, skills): a pattern on the Portuguese text and
 * its English, as a replacement string ($1…) or a function of the match (`tr` translates a captured part).
 */
export const ANALYSIS_PATTERNS: [RegExp, string | ((m: RegExpExecArray, tr: (s: string) => string) => string)][] = []
