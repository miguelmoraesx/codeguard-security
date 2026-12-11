const $ = id => document.getElementById(id);
const maxFiles = 8;
const maxFileBytes = 500_000;
const maxCodeCharacters = 500_000;
const pageSize = 10;
const encoder = new TextEncoder();
const number = new Intl.NumberFormat('pt-BR');
const severity = {
  critical: { label: 'Crítica', weight: 4 },
  high: { label: 'Alta', weight: 3 },
  medium: { label: 'Média', weight: 2 },
  low: { label: 'Baixa', weight: 1 }
};
const knownLanguages = { javascript: 'JavaScript', python: 'Python', php: 'PHP', text: 'Texto' };
const extensions = { js: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'javascript', py: 'python', php: 'php' };
const keywordSource = {
  javascript: 'async|await|break|case|catch|class|const|else|export|for|from|function|if|import|let|new|null|return|throw|try|var|while|yield|true|false|undefined',
  python: 'and|as|async|await|class|def|elif|else|except|False|for|from|if|import|in|lambda|None|not|or|pass|raise|return|self|True|try|with|yield',
  php: 'class|echo|else|elseif|false|foreach|function|if|include|namespace|new|null|private|public|require|return|true|use|while'
};
const tokenRules = Object.fromEntries(Object.entries(keywordSource).map(([language, words]) => {
  const comment = language === 'python' ? '#.*' : language === 'php' ? '\\/\\/.*|#.*' : '\\/\\/.*';
  const literals = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60/.source;
  return [language, new RegExp('(?<comment>' + comment + ')|(?<string>' + literals + ')|(?<keyword>\\b(?:' + words + ')\\b)|(?<number>\\b\\d+(?:\\.\\d+)?\\b)', 'g')];
}));
const safeExamples = {
  CG001: { javascript: 'const apiKey = process.env.API_KEY;', python: 'api_key = os.environ["API_KEY"]', php: '$apiKey = getenv("API_KEY");' },
  CG003: { javascript: 'element.textContent = userMessage;' },
  CG004: {
    javascript: 'const input = JSON.parse(rawText);\nvalidateExpectedFields(input);',
    python: 'payload = json.loads(raw_text)\nvalidate_expected_fields(payload)'
  },
  CG005: { php: '$stmt = $pdo->prepare("SELECT title FROM articles WHERE id = ?");\n$stmt->execute([$articleId]);' },
  CG007: {
    javascript: 'const token = crypto.randomBytes(32).toString("hex");',
    python: 'token = secrets.token_hex(32)'
  },
  CG009: { python: 'app.run(debug=False)', php: 'ini_set("display_errors", "0");' },
  CG010: { php: 'echo htmlspecialchars($message, ENT_QUOTES, "UTF-8");' },
  CG011: { javascript: 'router.get("/admin", requireLogin, requireAdmin, listItems);' },
  CG012: { javascript: 'const fields = validateAllowedFields(req.body);\nawait updateAuthorizedRecord(req.user, fields);' }
};
const examples = [
  {
    name: 'exemplo-com-achados.js',
    code: [
      '// Exemplo sintético de revisão.',
      'const api_key = "EXEMPLO_SINTETICO";',
      'const password = "EXEMPLO";',
      '',
      'app.get("/admin", (req, res) => {',
      '  const query = "SELECT * FROM users WHERE id = " + req.query.id;',
      '  panel.innerHTML = req.query.name;',
      '  const resetToken = Math.random().toString(36);',
      '  res.json({ query, resetToken });',
      '});'
    ].join('\n')
  },
  {
    name: 'exemplo-corrigido.js',
    code: [
      '// Exemplo sintético com correções dos padrões revisados.',
      'const api_key = process.env.API_KEY;',
      '',
      'app.get("/admin", authenticate, authorize("admin"), (req, res) => {',
      '  const id = Number(req.query.id);',
      '  if (!Number.isSafeInteger(id)) return res.sendStatus(400);',
      '  const query = "SELECT * FROM users WHERE id = ?";',
      '  panel.textContent = req.query.name;',
      '  const resetToken = crypto.randomBytes(32).toString("hex");',
      '  res.json({ query, parameters: [id], resetToken });',
      '});'
    ].join('\n')
  }
];

const files = [];
let fileSequence = 0;
let activeId;
let editorLines = 0;
let loadingFiles = false;
let analysis;
let report;
let failure;
let page = 1;
let gutterFrame = 0;
let sourceLines = [''];
let flaggedLines = new Map();
let renderedViewport;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeFile(name, code = '', language = 'auto') {
  return { id: ++fileSequence, name, code, language, revision: 0 };
}

function activeFile() {
  return files.find(file => file.id === activeId);
}

function setMessage(message = '', tone = 'info') {
  $('message').dataset.tone = tone;
  $('message').textContent = message;
}

function displayName(file) {
  return file.name.trim() || 'Trecho sem nome';
}

function fileLanguage(file) {
  if (file.language !== 'auto') return file.language;
  const extension = file.name.toLowerCase().split('.').at(-1);
  return Object.hasOwn(extensions, extension) ? extensions[extension] : 'text';
}

function renderTabs(busy) {
  const tabs = $('fileTabs');
  tabs.replaceChildren(...files.map((file, index) => {
    const current = file.id === activeId;
    const tab = element('button', 'editor-tab', displayName(file));
    tab.id = 'editor-tab-' + file.id;
    tab.type = 'button';
    tab.dataset.fileId = file.id;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(current));
    tab.setAttribute('aria-controls', 'editorView');
    tab.tabIndex = current && !busy ? 0 : -1;
    tab.disabled = busy;
    tab.addEventListener('click', () => activateTab(file.id));
    tab.addEventListener('keydown', event => {
      let target;
      if (event.key === 'ArrowRight') target = files[(index + 1) % files.length];
      else if (event.key === 'ArrowLeft') target = files[(index + files.length - 1) % files.length];
      else if (event.key === 'Home') target = files[0];
      else if (event.key === 'End') target = files.at(-1);
      else return;
      event.preventDefault();
      activateTab(target.id);
    });
    return tab;
  }));
  $('editorView').setAttribute('aria-labelledby', 'editor-tab-' + activeId);
}

function activateTab(id) {
  if (id !== activeId) selectFile(id);
  $('editor-tab-' + id).focus();
}

function renderFiles() {
  const busy = Boolean(analysis || loadingFiles);
  const list = $('fileList');
  list.replaceChildren(...files.map(file => {
    const li = element('li');
    const row = element('button', 'button secondary file-row');
    row.type = 'button';
    row.dataset.fileId = file.id;
    row.append(element('span', '', displayName(file)));
    if (file.id === activeId) row.setAttribute('aria-current', 'true');
    row.disabled = busy;
    row.addEventListener('click', () => selectFile(file.id));
    li.append(row);

    const remove = element('button', 'button secondary file-remove', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Remover ' + displayName(file));
    remove.disabled = busy || files.length === 1;
    remove.addEventListener('click', () => {
      files.splice(files.indexOf(file), 1);
      selectFile(activeId === file.id ? files[0].id : activeId);
      list.querySelector('[aria-current="true"]').focus();
      updateReportWarning();
    });
    li.append(remove);
    return li;
  }));
  $('fileCount').textContent = files.length + ' / ' + maxFiles;
  $('newFile').disabled = busy || files.length >= maxFiles;
  $('fileInput').disabled = busy || files.length >= maxFiles;
  renderTabs(busy);
}

function selectFile(id) {
  activeId = id;
  const file = activeFile();
  $('filename').value = file.name;
  $('language').value = file.language;
  $('code').value = file.code;
  $('code').scrollTop = 0;
  $('code').scrollLeft = 0;
  renderFiles();
  updateStats();
}

function saveEditor() {
  if (analysis || loadingFiles) return;
  const file = activeFile();
  file.revision++;
  file.name = $('filename').value;
  file.language = $('language').value;
  file.code = $('code').value;
  updateReportWarning();
  renderSourceContext();
}

function renderSourceContext() {
  const file = activeFile();
  const result = report?.results.find(entry => entry.id === file.id && entry.revision === file.revision);
  const editorLanguage = fileLanguage(file);
  $('languageStatus').textContent = knownLanguages[editorLanguage];
  $('activeFileLabel').textContent = displayName(file);
  $('activeFileState').textContent = result
    ? number.format(result.data.summary.total) + ' sinais na análise atual'
    : 'Aguardando análise desta versão';
  flaggedLines = new Map();
  for (const item of result?.data.findings ?? []) {
    if (!Object.hasOwn(severity, item.severity)) continue;
    const previous = flaggedLines.get(item.line);
    if (!previous || severity[previous].weight < severity[item.severity].weight) {
      flaggedLines.set(item.line, item.severity);
    }
  }
  renderedViewport = undefined;
  drawGutter();
}

function appendTokens(row, line, rule) {
  if (!rule) {
    row.textContent = line;
    return;
  }
  let cursor = 0;
  for (const match of line.matchAll(rule)) {
    row.append(line.slice(cursor, match.index));
    const kind = Object.keys(match.groups).find(name => match.groups[name] !== undefined);
    row.append(element('span', 'code-token code-token-' + kind, match[0]));
    cursor = match.index + match[0].length;
  }
  row.append(line.slice(cursor));
}

function drawGutter() {
  cancelAnimationFrame(gutterFrame);
  gutterFrame = requestAnimationFrame(() => {
    const textarea = $('code');
    const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight);
    if (!lineHeight) return;
    const top = Math.max(0, Math.floor(textarea.scrollTop / lineHeight));
    const count = Math.min(82, Math.max(0, Math.min(sourceLines.length - top, Math.ceil(textarea.clientHeight / lineHeight) + 1)));
    const displacement = top * lineHeight - textarea.scrollTop;
    const numbers = $('lineNumbers');
    const syntax = $('syntaxLines');
    numbers.style.transform = 'translateY(' + displacement + 'px)';
    syntax.style.transform = 'translate(' + (-textarea.scrollLeft) + 'px, ' + displacement + 'px)';
    syntax.parentElement.style.inlineSize = textarea.clientWidth + 'px';
    if (renderedViewport === top + ':' + count) return;
    renderedViewport = top + ':' + count;
    const visible = sourceLines.slice(top, top + count);
    const rule = tokenRules[fileLanguage(activeFile())];
    const colorized = Boolean(rule && visible.length > 0 && visible.every(line => line.length <= 1_200));
    const lines = [], labels = [];
    for (const [index, line] of visible.entries()) {
      const number = top + index + 1;
      const lineSeverity = flaggedLines.get(number);
      const label = element('span', 'gutter-number', number);
      if (lineSeverity) label.dataset.severity = lineSeverity;
      labels.push(label);
      if (colorized) {
        const row = element('span', 'code-row');
        if (lineSeverity) row.dataset.severity = lineSeverity;
        appendTokens(row, line, rule);
        lines.push(row);
      }
    }
    $('codeStage').classList.toggle('is-colorized', colorized);
    numbers.replaceChildren(...labels);
    syntax.replaceChildren(...lines);
  });
}

function updateStats() {
  const value = $('code').value;
  if (value.length > maxCodeCharacters) {
    $('code').value = activeFile().code;
    setMessage('Reduza o trecho para até 500.000 caracteres.', 'error');
    return;
  }
  sourceLines = value.split('\n');
  editorLines = value.length ? sourceLines.length : 0;
  const bytes = encoder.encode(value).length;
  $('codeStats').textContent = number.format(editorLines) + ' linhas · ' + number.format(bytes) + ' B';
  renderSourceContext();
}

function setBusy() {
  const busy = Boolean(analysis || loadingFiles);
  $('analyzeButton').disabled = busy;
  $('sampleButton').disabled = busy;
  $('exampleReview').disabled = busy;
  $('exampleClean').disabled = busy;
  $('filename').readOnly = busy;
  $('code').readOnly = busy;
  $('language').disabled = busy;
  $('stopButton').hidden = !analysis;
  $('codeStage').classList.toggle('is-scanning', Boolean(analysis));
  $('analyzeLabel').textContent = analysis ? 'Analisando…' : 'Executar análise';
  renderFiles();
}

function showRunState(state, label) {
  $('scanState').dataset.state = state;
  $('scanLabel').textContent = label;
}

const runLabels = {
  idle: 'Aguardando código',
  ready: 'Pronto para analisar',
  running: 'Analisando',
  'with-findings': 'Concluída · com achados',
  'without-findings': 'Concluída · sem achados',
  stale: 'Relatório desatualizado',
  error: 'Falha na análise',
  cancelled: 'Análise interrompida',
  partial: 'Resultado parcial'
};

function showView({ focus = false } = {}) {
  const hash = location.hash;
  const workspace = hash === '#analisar';
  const results = hash === '#resultados';
  const inApp = workspace || results;
  document.body.dataset.view = workspace ? 'workspace' : results ? 'results' : 'landing';
  document.querySelectorAll('.product-stage, .product-demo, .product-principles, .site-footer').forEach(node => {
    node.hidden = inApp;
  });
  document.querySelector('.topbar nav:not(.app-nav)').hidden = inApp;
  document.querySelector('.nav-cta').hidden = inApp;
  document.querySelector('.app-nav').hidden = !inApp;
  document.querySelectorAll('.app-nav a').forEach(link => {
    if (link.hash === hash) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  $('analisar').hidden = !workspace;
  $('resultados').hidden = !results;
  if (workspace) drawGutter();
  if (inApp && focus) {
    window.scrollTo(0, 0);
    (workspace ? $('workspaceTitle') : $('reportTitle')).focus({ preventScroll: true });
  }
}

function openView(hash) {
  if (location.hash !== hash) history.pushState(null, '', hash);
  showView({ focus: true });
}

function isPristine() {
  return files.length === 1 && files[0].revision === 0 && !files[0].code;
}

function addEntry(file) {
  if (isPristine()) files.splice(0, 1);
  if (files.length >= maxFiles) return false;
  files.push(file);
  return true;
}

function setSampleTray(open) {
  $('sampleButton').setAttribute('aria-expanded', String(open));
  $('samples').hidden = !open;
}

function addExample(example) {
  if (analysis || loadingFiles) return false;
  const file = makeFile(example.name, example.code, 'javascript');
  if (!addEntry(file)) {
    setMessage('Remova um arquivo da sessão antes de carregar outro exemplo.', 'error');
    return false;
  }
  selectFile(file.id);
  setSampleTray(false);
  setMessage('Exemplo sintético carregado. Execute a análise para ver o resultado.');
  updateReportWarning();
  $('code').focus();
  return true;
}

async function decodeFile(file) {
  if (!/\.(?:m?js|cjs|ts|py|php|txt)$/i.test(file.name)) throw new Error('extensão incompatível');
  if (file.size > maxFileBytes) throw new Error('acima de 500 kB');
  let code;
  try {
    code = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error('arquivo ilegível ou codificação diferente de UTF-8');
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(code)) throw new Error('conteúdo binário');
  if (!code.trim()) throw new Error('arquivo vazio');
  const name = file.name.normalize('NFC');
  if (!/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]{0,119}$/u.test(name)) throw new Error('nome incompatível');
  return makeFile(name, code);
}

async function loadFiles(selected, focusTarget) {
  if (!selected.length || analysis || loadingFiles) return;
  loadingFiles = true;
  setBusy();
  setMessage('Lendo arquivos…');
  const failures = [];
  let last;
  let accepted = 0;
  const capacity = maxFiles - files.length + Number(isPristine());
  for (const file of selected.slice(0, capacity)) {
    try {
      const decoded = await decodeFile(file);
      if (addEntry(decoded)) {
        accepted++;
        last = decoded;
      }
    } catch (error) {
      failures.push(file.name.slice(0, 120) + ' (' + error.message + ')');
    }
  }
  if (selected.length > capacity) failures.push('Limite de arquivos atingido');
  loadingFiles = false;
  setBusy();
  if (last) selectFile(last.id);
  updateReportWarning();
  const acceptedMessage = accepted ? accepted + (accepted === 1 ? ' arquivo carregado.' : ' arquivos carregados.') : '';
  setMessage([acceptedMessage, ...failures].filter(Boolean).join(' '), failures.length ? 'warning' : 'info');
  (focusTarget.disabled ? $('code') : focusTarget).focus();
}

function snapshot() {
  return files.filter(file => file.code.trim()).map(file => ({
    ...file,
    name: file.name.trim() || 'trecho.js'
  }));
}

async function requestAnalysis(file, signal) {
  const { name: filename, code, language } = file;
  const response = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, code, language }),
    redirect: 'error',
    signal
  });
  const data = await response.json();
  if (!response.ok) {
    const message = typeof data.error === 'string' ? data.error : 'A análise não foi concluída.';
    throw Object.assign(new Error(message), { public: true });
  }
  if (!data.meta || !data.summary || !Array.isArray(data.findings)) throw new Error('Resposta de análise inválida');
  return { data, id: file.id, revision: file.revision };
}

async function analyze(event) {
  event.preventDefault();
  if (analysis || loadingFiles) return;
  const inputs = snapshot();
  if (!inputs.length) {
    setMessage('Cole um trecho ou carregue um arquivo para analisar.', 'error');
    $('code').focus();
    return;
  }
  analysis = new AbortController();
  const controller = analysis;
  const { signal } = controller;
  const revisions = revisionsOf(inputs);
  failure = undefined;
  const results = [];
  const failures = [];
  const started = performance.now();
  setBusy();
  updateReportWarning();
  for (const [index, file] of inputs.entries()) {
    if (signal.aborted) break;
    setMessage('Analisando ' + file.name + ' · ' + index + '/' + inputs.length + ' processados.');
    try {
      const result = await requestAnalysis(file, signal);
      if (!signal.aborted) results.push(result);
    } catch (error) {
      if (signal.aborted) break;
      const message = error.public ? error.message : 'Falha de comunicação com o serviço CodeGuard.';
      failures.push({ filename: file.name, message });
    }
  }
  if (analysis !== controller) return;
  analysis = undefined;
  setBusy();

  if (results.length) {
    report = {
      results,
      failures,
      inputCount: inputs.length,
      revisions,
      duration: performance.now() - started,
      cancelled: signal.aborted
    };
    renderReport();
    const done = results.length + '/' + inputs.length + ' arquivos analisados.';
    const status = signal.aborted ? 'Análise interrompida. ' : 'Análise concluída. ';
    setMessage(status + done, signal.aborted || failures.length ? 'warning' : 'info');
    openView('#resultados');
  } else {
    report = undefined;
    failure = { revisions, state: signal.aborted ? 'cancelled' : 'error' };
    renderReport();
    const message = signal.aborted ? 'Análise interrompida no navegador.' : failures.map(file => file.filename + ': ' + file.message).join(' ');
    setMessage(message, signal.aborted ? 'warning' : 'error');
    $('analyzeButton').focus();
  }
}

function updateReportWarning() {
  const current = revisionsOf(files);
  const state = analysisState({ running: Boolean(analysis), current, report, failure });
  showRunState(state, runLabels[state]);
  $('resultados').dataset.reportState = state;
  $('reportFreshness').hidden = state !== 'stale';
  $('reviewAgain').textContent = current.length ? 'Reanalisar arquivos' : 'Adicionar código';
  if (state === 'stale') setMessage('Os achados anteriores continuam disponíveis em Resultados.', 'warning');
  else if (state === 'ready' || state === 'idle') setMessage();
  if (!report) return;
  const warnings = [];
  const partial = report.results.filter(result => result.data.meta.partial);
  if (partial.length) {
    warnings.push('Resultado parcial em ' + partial.length + (partial.length === 1 ? ' arquivo.' : ' arquivos.'));
  }
  if (report.cancelled) warnings.push('A sessão foi interrompida. São exibidas as análises concluídas.');
  warnings.push(...report.failures.map(file => file.filename + ': ' + file.message));
  if (state === 'running') warnings.push('Uma nova análise está em andamento. Este relatório é da execução anterior.');
  $('reportWarning').textContent = warnings.join(' ');
  $('reportWarning').hidden = !warnings.length;
}

function fillSelect(id, options, placeholder) {
  const select = $(id);
  select.replaceChildren(new Option(placeholder, ''), ...options.map(([label, value]) => new Option(label, value)));
}

function svgNode(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function renderSeverityChart(counts, total) {
  const svg = svgNode('svg', { viewBox: '0 0 100 100', focusable: 'false' });
  const circle = { cx: 50, cy: 50, r: 41, pathLength: 100 };
  svg.append(svgNode('circle', { ...circle, class: 'ring-track' }));
  let offset = 0;
  for (const [key, value] of Object.entries(counts)) {
    if (!value || !total) continue;
    const part = value * 100 / total;
    svg.append(svgNode('circle', {
      ...circle,
      class: 'ring-segment ' + key,
      'stroke-dasharray': part + ' ' + (100 - part),
      'stroke-dashoffset': -offset,
      transform: 'rotate(-90 50 50)'
    }));
    offset += part;
  }
  $('severityChart').replaceChildren(svg, element('span', 'ring-label', number.format(total)));
}

function renderCategoryChart(categories) {
  const chart = $('categoryChart');
  if (!categories.length) {
    chart.replaceChildren(element('p', 'metadata', 'Sem categorias sinalizadas.'));
    return;
  }
  const max = Math.max(...categories.map(([, count]) => count));
  chart.replaceChildren(...categories.map(([name, count]) => {
    const button = element('button', 'category-bar');
    button.type = 'button';
    button.dataset.category = name;
    button.setAttribute('aria-pressed', 'false');
    const value = element('span', 'category-count', number.format(count));
    const meter = element('progress', 'category-meter');
    meter.max = max;
    meter.value = count;
    meter.setAttribute('aria-hidden', 'true');
    button.append(element('span', 'category-name', name), value, meter);
    button.addEventListener('click', () => {
      const filter = $('categoryFilter');
      filter.value = filter.value === name ? '' : name;
      page = 1;
      renderFindings();
    });
    return button;
  }));
}

function searchKey(value) {
  return String(value).normalize('NFD').replace(/\p{M}+/gu, '').toLocaleLowerCase('pt-BR');
}

function renderReport() {
  $('reportContent').hidden = !report;
  $('reportActions').hidden = !report;
  $('reportEmpty').hidden = Boolean(report);
  if (!report) {
    $('reportSubtitle').textContent = 'Execute uma análise para consultar os achados e suas recomendações.';
    renderSourceContext();
    updateReportWarning();
    return;
  }
  report.findings = report.results.flatMap(result => result.data.findings.map(item => ({
    result, item,
    searchText: searchKey([item.title, item.ruleId, item.cwe, item.category, item.description, result.data.meta.filename].join(' '))
  })));
  report.findings.sort((a, b) => (severity[b.item.severity]?.weight || 0) - (severity[a.item.severity]?.weight || 0));
  const counts = { critical: 0, high: 0, medium: 0, low: 0 };
  const categories = new Map();
  for (const result of report.results) {
    for (const key of Object.keys(counts)) counts[key] += result.data.summary.counts[key] || 0;
    for (const [key, count] of Object.entries(result.data.summary.categories ?? {})) {
      categories.set(key, (categories.get(key) ?? 0) + count);
    }
  }
  for (const [key, count] of Object.entries(counts)) $(key).textContent = number.format(count);
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  $('total').textContent = number.format(total);
  const duration = number.format(Math.round(report.duration)) + ' ms';
  $('reportDuration').textContent = duration;
  $('analyzedFiles').textContent = number.format(report.results.length);
  $('reportSubtitle').textContent = report.results.length + '/' + report.inputCount + ' arquivos concluídos · ' + duration + ' na sessão';
  $('severityFilter').value = '';
  $('findingSearch').value = '';
  fillSelect('fileFilter', report.results.map(result => [result.data.meta.filename, result.id]), 'Todos');
  const rankedCategories = [...categories.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  fillSelect('categoryFilter', rankedCategories.map(([category]) => [category, category]), 'Todas');
  renderSeverityChart(counts, total);
  renderCategoryChart(rankedCategories);
  page = 1;
  updateReportWarning();
  renderFindings();
  renderSourceContext();
}

function revealSource(result, item) {
  const file = files.find(file => file.id === result.id && file.revision === result.revision);
  if (!file || analysis || loadingFiles) {
    openView('#analisar');
    setMessage('O arquivo do relatório precisa estar disponível na versão analisada.', 'warning');
    $('analyzeButton').focus();
    return;
  }
  openView('#analisar');
  selectFile(file.id);
  const editor = $('code');
  let start = 0;
  for (let line = 1; line < item.line && start < editor.value.length; line++) {
    const newline = editor.value.indexOf('\n', start);
    start = newline < 0 ? editor.value.length : newline + 1;
  }
  const end = editor.value.indexOf('\n', start);
  editor.focus();
  editor.setSelectionRange(start, end < 0 ? editor.value.length : end);
  const lineHeight = parseFloat(getComputedStyle(editor).lineHeight);
  editor.scrollTop = Math.max(0, lineHeight * (item.line - 3));
  drawGutter();
}

function renderFinding({ result, item }) {
  const knownSeverity = Object.hasOwn(severity, item.severity) ? severity[item.severity] : null;
  const node = element('details', 'finding');
  if (knownSeverity) node.classList.add(item.severity);
  const header = element('summary');
  const title = element('span', 'finding-title', item.title);
  title.append(element('span', 'finding-summary-meta', [
    result.data.meta.filename,
    'linha ' + item.line,
    item.ruleId,
    item.category
  ].filter(Boolean).join(' · ')));
  header.append(element('span', 'severity-badge', knownSeverity?.label || 'Revisar'), title);
  const body = element('div', 'finding-body');
  if (item.description) body.append(element('p', '', item.description));
  if (item.rationale) {
    const impact = element('p', 'muted');
    impact.append(element('strong', '', 'Impacto possível. '), document.createTextNode(item.rationale));
    body.append(impact);
  }
  const evidence = element('div', 'finding-code');
  evidence.append(element('span', '', item.line), element('code', '', item.evidence || 'Consulte a linha indicada no editor.'));
  const recommendation = element('p');
  recommendation.append(element('strong', '', 'Como corrigir. '), document.createTextNode(item.recommendation));
  const references = [item.cwe, item.owasp, 'Confiança ' + item.confidence].filter(Boolean).join(' · ');
  const reveal = element('button', 'button text-button compact reveal', 'Selecionar linha no editor');
  reveal.type = 'button';
  reveal.addEventListener('click', () => revealSource(result, item));
  body.append(element('h4', 'finding-label', 'Evidência sanitizada'), evidence, recommendation);
  const fix = Object.hasOwn(safeExamples, item.ruleId) && safeExamples[item.ruleId][result.data.meta.language];
  if (typeof fix === 'string') {
    const sample = element('pre', 'finding-example');
    sample.append(element('code', '', fix));
    body.append(element('h4', 'finding-label', 'Exemplo de correção'), sample);
  }
  body.append(element('p', 'metadata', references), reveal);
  node.append(header, body);
  return node;
}

function renderFindings() {
  if (!report) return;
  const selectedSeverity = $('severityFilter').value;
  const selectedFile = $('fileFilter').value;
  const selectedCategory = $('categoryFilter').value;
  const query = searchKey($('findingSearch').value).trim();
  $('categoryChart').querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.category === selectedCategory));
  });
  const matching = report.findings.filter(({ result, item, searchText }) => (
    (!selectedSeverity || item.severity === selectedSeverity)
    && (!selectedFile || String(result.id) === selectedFile)
    && (!selectedCategory || item.category === selectedCategory)
    && (!query || searchText.includes(query))
  ));
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  page = Math.min(pages, Math.max(1, page));
  const start = (page - 1) * pageSize;
  const list = $('findings');
  list.replaceChildren(...matching.slice(start, start + pageSize).map(renderFinding));
  if (!matching.length) {
    const filtered = selectedSeverity || selectedFile || selectedCategory || query;
    const empty = report.results.some(result => result.data.meta.partial)
      ? 'A parte analisada não trouxe achados disponíveis nesta vista.'
      : 'Nenhum padrão inseguro das regras aplicadas foi sinalizado.';
    list.append(element('p', 'no-findings', filtered ? 'Nenhum achado corresponde aos filtros.' : empty));
  }
  $('pageSummary').textContent = number.format(matching.length) + (matching.length === 1 ? ' achado na vista' : ' achados na vista');
  $('pageLabel').textContent = page + ' / ' + pages;
  $('pagination').hidden = pages === 1;
  $('previous').disabled = page <= 1;
  $('next').disabled = page >= pages;
}

function download() {
  if (!report) return;
  const payload = {
    format: 'codeguard-session',
    exportedAt: new Date().toISOString(),
    requestedFiles: report.inputCount,
    cancelled: report.cancelled,
    stale: $('resultados').dataset.reportState === 'stale',
    durationMs: Math.round(report.duration),
    results: report.results.map(result => result.data),
    failures: report.failures
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  const link = element('a');
  link.href = url;
  link.download = 'codeguard-relatorio.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('exportStatus').textContent = 'Relatório JSON disponibilizado para download.';
}

$('analysisForm').addEventListener('submit', analyze);
$('reviewAgain').addEventListener('click', () => {
  openView('#analisar');
  if (revisionsOf(files).length) $('analysisForm').requestSubmit();
  else $('code').focus();
});
document.addEventListener('click', event => {
  const link = event.target.closest('a[href="#analisar"], a[href="#resultados"]');
  if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  openView(link.hash);
});
window.addEventListener('hashchange', () => showView({ focus: true }));
$('stopButton').addEventListener('click', () => analysis?.abort());
$('code').addEventListener('paste', event => {
  const editor = event.currentTarget;
  const size = event.clipboardData?.getData('text/plain').length ?? 0;
  if (editor.value.length - (editor.selectionEnd - editor.selectionStart) + size > maxCodeCharacters) {
    event.preventDefault();
    setMessage('A colagem excede 500.000 caracteres. Envie trechos menores.', 'error');
  }
});
$('code').addEventListener('input', () => {
  if ($('code').value.length > maxCodeCharacters) return updateStats();
  saveEditor();
  updateStats();
});
$('code').addEventListener('scroll', drawGutter);
new ResizeObserver(drawGutter).observe($('code'));
$('filename').addEventListener('input', () => {
  saveEditor();
  renderFiles();
});
$('language').addEventListener('change', saveEditor);
$('sampleButton').addEventListener('click', () => setSampleTray($('samples').hidden));
$('exampleReview').addEventListener('click', () => addExample(examples[0]));
$('exampleClean').addEventListener('click', () => addExample(examples[1]));
$('fileInput').addEventListener('change', event => {
  const selected = Array.from(event.target.files);
  event.target.value = '';
  loadFiles(selected, event.target);
});
document.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  const overEditor = $('editorPanel').contains(event.target) && !analysis && !loadingFiles;
  $('codeStage').classList.toggle('is-dragging', overEditor);
  event.dataTransfer.dropEffect = overEditor ? 'copy' : 'none';
});
document.addEventListener('drop', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  $('codeStage').classList.remove('is-dragging');
  if ($('editorPanel').contains(event.target)) loadFiles(Array.from(event.dataTransfer.files), $('code'));
});
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) $('codeStage').classList.remove('is-dragging');
});
$('analysisForm').addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    $('analysisForm').requestSubmit();
  }
});
$('newFile').addEventListener('click', () => {
  const file = makeFile('trecho-' + (fileSequence + 1) + '.js');
  if (!addEntry(file)) return;
  selectFile(file.id);
  $('code').focus();
});
for (const id of ['severityFilter', 'fileFilter', 'categoryFilter']) {
  $(id).addEventListener('change', () => {
    page = 1;
    renderFindings();
  });
}
$('findingSearch').addEventListener('input', () => {
  page = 1;
  renderFindings();
});
$('previous').addEventListener('click', () => { page--; renderFindings(); });
$('next').addEventListener('click', () => { page++; renderFindings(); });
$('jsonButton').addEventListener('click', download);
$('printButton').addEventListener('click', () => window.print());
let collapsedForPrint = [];
window.addEventListener('beforeprint', () => {
  collapsedForPrint = [...$('findings').querySelectorAll('details:not([open])')];
  collapsedForPrint.forEach(details => { details.open = true; });
});
window.addEventListener('afterprint', () => {
  collapsedForPrint.forEach(details => { details.open = false; });
  collapsedForPrint = [];
});

files.push(makeFile('trecho.js'));
selectFile(files[0].id);
import { revisionsOf, analysisState } from './session-state.js';

updateReportWarning();
showView();
