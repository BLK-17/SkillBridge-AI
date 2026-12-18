import { SUPPORTED_LANGUAGES, formatVerdictSummary } from '../src/index.js';
console.log('7 languages:', SUPPORTED_LANGUAGES.join(', '));
console.log(formatVerdictSummary({ verdict: 'accepted', publicPassed: 3, publicTotal: 3, hiddenPassed: 12, hiddenTotal: 12, passedCount: 15, totalCount: 15 }));
