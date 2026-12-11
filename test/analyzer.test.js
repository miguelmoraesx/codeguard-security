import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, detectLanguage, MAX_FINDINGS, MAX_LINE_LENGTH, publicRules } from '../src/analyzer.js';
import { corpus } from './fixtures/rule-corpus.js';

test('detecta linguagem pela extensão', () => {
  assert.equal(detectLanguage('app.py'), 'python');
  assert.equal(detectLanguage('index.php'), 'php');
  assert.equal(detectLanguage('server.js'), 'javascript');
});

test('encontra segredo e redige a evidência', () => {
  const result = analyze({ code: 'const api_key = "segredo-super-secreto";', filename: 'app.js' });
  assert.equal(result.summary.counts.critical, 1);
  assert.equal(result.findings[0].ruleId, 'CG001');
  assert.doesNotMatch(result.findings[0].evidence, /segredo-super-secreto/);
});

test('detecta XSS e rota sem proteção', () => {
  const code = `app.get('/admin', (req, res) => {\nview.innerHTML = req.query.name;\n});`;
  const result = analyze({ code, filename: 'routes.js' });
  assert.ok(result.findings.some(item => item.ruleId === 'CG003'));
  assert.ok(result.findings.some(item => item.ruleId === 'CG011'));
});

test('não marca rota com middleware de autenticação', () => {
  const result = analyze({ code: "app.get('/admin', authenticate, handler);", filename: 'routes.js' });
  assert.equal(result.findings.some(item => item.ruleId === 'CG011'), false);
});

test('analisa código seguro sem achados conhecidos', () => {
  const code = `const label = document.querySelector('#label');\nlabel.textContent = user.name;`;
  const result = analyze({ code, filename: 'safe.js' });
  assert.equal(result.summary.total, 0);
  assert.equal(result.summary.score, 100);
});

test('catálogo tem metadados, ordem e referências para todas as regras do corpus', () => {
  assert.deepEqual(publicRules.map(rule => rule.id), [...new Set(corpus.map(item => item.rule))]);
  for (const rule of publicRules) {
    assert.match(rule.cwe, /^CWE-\d+$/);
    assert.match(rule.owasp, /^A\d\d:2021/);
    assert.ok(rule.category && rule.description && rule.rationale && rule.recommendation);
    assert.ok(rule.languages.length);
    assert.equal(typeof rule.find, 'undefined');
  }
});

test('corpus confirma casos dentro do escopo e localização das ocorrências', () => {
  for (const sample of corpus.filter(item => !item.knownLimit)) {
    const label = `${sample.rule} — ${sample.name}`;
    const report = analyze(sample);
    const finding = report.findings.find(item => item.ruleId === sample.rule);
    assert.equal(finding?.line ?? null, sample.expectedLine, label);
    if (!finding) continue;
    const rule = publicRules.find(item => item.id === sample.rule);
    assert.equal(finding.severity, rule.severity, label);
    assert.equal(finding.recommendation, rule.recommendation, label);
    assert.equal(report.meta.filename, sample.filename, label);
    assert.ok(finding.column >= 1, label);
  }
});

test('a resposta não contém o valor de campos privados vizinhos ao achado', () => {
  const report = analyze({ code: 'const details = "MARCADOR-PRIVADO-SINTETICO"; panel.innerHTML = content;' });
  assert.equal(report.findings[0].ruleId, 'CG003');
  assert.doesNotMatch(JSON.stringify(report), /MARCADOR-PRIVADO-SINTETICO|panel\.innerHTML/);
});

test('limita achados retornados, preserva totais e prioriza severidade', () => {
  const lowSeverity = Array.from({ length: MAX_FINDINGS + 3 }, () => 'const cfg = { debug: true };');
  const code = [...lowSeverity, 'const api_key = "somente-teste";'].join('\n');
  const { findings, meta, summary } = analyze({ code });
  assert.equal(findings.length, MAX_FINDINGS);
  assert.equal(findings[0].ruleId, 'CG001');
  assert.equal(summary.total, MAX_FINDINGS + 4);
  assert.equal(summary.counts.medium, MAX_FINDINGS + 3);
  assert.equal(summary.categories.Credenciais, 1);
  assert.equal(meta.omittedFindings, 4);
  assert.equal(meta.skippedLines, 0);
  assert.equal(meta.partial, true);
});

test('linha excessiva torna cobertura incompleta e não é contabilizada como limpa', () => {
  const code = ' '.repeat(MAX_LINE_LENGTH + 1) + '\nconst harmless = true;';
  const { meta, summary } = analyze({ code });
  assert.equal(meta.skippedLines, 1);
  assert.equal(meta.scannedLines, 1);
  assert.equal(meta.omittedFindings, 0);
  assert.equal(meta.partial, true);
  assert.equal(summary.risk, 'indeterminado');
  assert.equal(summary.score, null);
});

test('lida com CRLF, CR e extensão que coincide com propriedade herdada', () => {
  const result = analyze({ code: 'const ok = 1;\r\n\r  panel.innerHTML = input;', filename: 'file.__proto__' });
  assert.equal(result.meta.language, 'javascript');
  assert.equal(result.findings[0].line, 3);
  assert.equal(result.findings[0].column, 8);
});

test('triagem reconhece credencial anotada e preserva a posição da chave', () => {
  const report = analyze({
    code: '  const jwtSecret: string | undefined = "demo-literal-only";',
    filename: 'local.ts'
  });
  const finding = report.findings.find(item => item.ruleId === 'CG001');
  assert.deepEqual([finding.line, finding.column], [1, 9]);
  assert.doesNotMatch(JSON.stringify(finding), /demo-literal-only/);
});

test('distingue escrita HTML, leitura de propriedade e texto dentro de literal', () => {
  const report = analyze({
    code: [
      'const current = widget["innerHTML"];',
      'widget["innerHTML"] += next;',
      'const guide = `widget.innerHTML = next;`;',
      'const el = <div dangerouslySetInnerHTML={{ __html: next }} />;'
    ].join('\n'),
    filename: 'widget.ts'
  });
  const findings = report.findings.filter(item => item.ruleId === 'CG003');
  assert.deepEqual(findings.map(item => item.line), [2, 4]);
});

test('distingue parâmetros SQL, chaves literais e campo de interpolação Python', () => {
  const report = analyze({
    code: [
      'select = f"SELECT id FROM audit WHERE tag = {{status}}"',
      'search = f"SELECT id FROM flags WHERE state = {state}"',
      'runner.execute("SELECT id FROM audit WHERE active = ?", (active,))'
    ].join('\n'),
    filename: 'demo.py'
  });
  const findings = report.findings.filter(item => item.ruleId === 'CG005');
  assert.deepEqual(findings.map(item => [item.line, item.column]), [[2, 10]]);
});

test('mascara comentários e literais escapados preservando a coluna de código', () => {
  const data = [
    'const note = "example \\" panel.innerHTML = notCode;"',
    '/* panel.innerHTML = notCode; ',
    ' still not code */  pane.innerHTML = template;'
  ];
  const report = analyze({ code: data.join('\n'), filename: 'sample.js' });
  const findings = report.findings.filter(item => item.ruleId === 'CG003');
  assert.deepEqual(findings.map(item => [item.line, item.column]), [[3, data[2].indexOf('.innerHTML') + 1]]);
});
