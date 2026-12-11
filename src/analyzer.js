import { RULES, publicRules } from './rules.js';
import { EXTENSION_LANGUAGE, SUPPORTED_LANGUAGES, scanLine } from './source-lines.js';

export { EXTENSION_LANGUAGE, SUPPORTED_LANGUAGES, publicRules };

export const MAX_LINE_LENGTH = 8_192;
export const MAX_FINDINGS = 200;
const severityCost = Object.freeze({ critical: 25, high: 15, medium: 7, low: 3 });
const severities = Object.keys(severityCost);
const rulesByLanguage = new Map(SUPPORTED_LANGUAGES.map(language => [
  language, RULES.filter(rule => rule.languages.includes(language))
]));

export function detectLanguage(filename = '', requested = 'auto') {
  if (rulesByLanguage.has(requested)) return requested;
  const extension = filename.toLowerCase().split('.').pop();
  return Object.hasOwn(EXTENSION_LANGUAGE, extension) ? EXTENSION_LANGUAGE[extension] : 'javascript';
}

function assessment(total, skippedLines, counts) {
  if (skippedLines && !total) return { score: null, risk: 'indeterminado' };
  const penalty = severities.reduce((sum, severity) => sum + counts[severity] * severityCost[severity], 0);
  const score = Math.max(0, 100 - penalty);
  let risk = 'crítico';
  if (score >= 90) risk = 'baixo';
  else if (score >= 70) risk = 'moderado';
  else if (score >= 40) risk = 'alto';
  return { score, risk };
}

function toFinding({ rule, line, column }) {
  const { id, find, languages, ...details } = rule;
  return { id: `${id}-${line}`, ruleId: id, line, column, ...details };
}

export function analyze({ code, filename = 'trecho.txt', language = 'auto' }) {
  if (typeof code !== 'string') throw new TypeError('O código deve ser texto.');
  const began = performance.now();
  const resolvedLanguage = detectLanguage(filename, language);
  const rules = rulesByLanguage.get(resolvedLanguage);
  const lines = code.split(/\r\n|\r|\n/);
  const state = { block: false, quote: '' };
  const buckets = { critical: [], high: [], medium: [], low: [] };
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  const categories = {};
  let total = 0;
  let skippedLines = 0;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (line.length > MAX_LINE_LENGTH) {
      skippedLines++;
      state.block = false;
      state.quote = '';
      continue;
    }
    if (!line.trim()) continue;
    const source = scanLine(line, resolvedLanguage, state);
    if (!source.text.trim()) continue;

    for (const rule of rules) {
      const match = rule.find(source, resolvedLanguage);
      if (match === null) continue;
      total++;
      counts[rule.severity]++;
      categories[rule.category] = (categories[rule.category] ?? 0) + 1;
      const bucket = buckets[rule.severity];
      if (bucket.length < MAX_FINDINGS) bucket.push({ rule, line: index + 1, column: match + 1 });
    }
  }

  const findings = severities.flatMap(severity => buckets[severity]).slice(0, MAX_FINDINGS).map(toFinding);
  const omittedFindings = total - findings.length;
  return {
    meta: {
      filename,
      language: resolvedLanguage,
      lines: lines.length,
      scannedLines: lines.length - skippedLines,
      skippedLines,
      rulesApplied: rules.length,
      findingsReturned: findings.length,
      omittedFindings,
      partial: skippedLines > 0 || omittedFindings > 0,
      analyzedAt: new Date().toISOString(),
      durationMs: +(performance.now() - began).toFixed(3),
      engine: 'CodeGuard'
    },
    summary: { total, counts, categories, ...assessment(total, skippedLines, counts) },
    findings,
    limitations: 'Análise heurística e localizada. A evidência descreve o padrão, sem reproduzir o código recebido. Revise os achados e o contexto na origem.'
  };
}
