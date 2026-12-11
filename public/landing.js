const sample = 'const api_key = "EXEMPLO_SINTETICO";\npainel.innerHTML = req.query.nome;';
const demo = document.getElementById('demonstracao');
const run = document.getElementById('tryDemo');
const status = document.getElementById('demoStatus');
const count = document.getElementById('demoScanCopy');
const findings = document.getElementById('demoFindings');

function selectStep(step) {
  demo.dataset.step = step;
  for (const button of demo.querySelectorAll('[data-demo-step]')) {
    button.setAttribute('aria-pressed', String(button.dataset.demoStep === step));
  }
  for (const panel of demo.querySelectorAll('[data-demo-panel]')) {
    panel.hidden = panel.dataset.demoPanel !== step;
  }
}

selectStep('source');

function paragraph(value) {
  const node = document.createElement('p');
  node.textContent = value;
  return node;
}

function renderRecommendations(matches) {
  findings.replaceChildren();
  if (!matches.length) findings.append(paragraph('O motor não sinalizou padrões nesta amostra.'));
  for (const item of matches) {
    const row = document.createElement('div');
    row.className = 'demo-result';
    const title = document.createElement('strong');
    title.textContent = item.title + ' · linha ' + item.line;
    row.append(title, paragraph(item.recommendation));
    findings.append(row);
  }
}

demo.addEventListener('click', event => {
  const button = event.target.closest('[data-demo-step]');
  if (button) selectStep(button.dataset.demoStep);
});

run.addEventListener('click', async () => {
  if (run.disabled) return;
  run.disabled = true;
  findings.replaceChildren(paragraph('Aguardando a resposta do motor.'));
  count.textContent = 'O motor local está revisando a amostra.';
  status.textContent = 'Analisando amostra…';
  selectStep('scan');
  try {
    const response = await fetch('/api/analyze', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'amostra.js', language: 'javascript', code: sample }),
      redirect: 'error', signal: AbortSignal.timeout(12_000)
    });
    if (!response.ok) throw new Error('Análise indisponível');
    const result = await response.json();
    const total = result.summary.total;
    count.textContent = total === 1 ? 'O motor sinalizou 1 achado.' : 'O motor sinalizou ' + total + ' achados.';
    renderRecommendations(result.findings);
    status.textContent = count.textContent + ' Recomendações disponíveis.';
    selectStep('fix');
  } catch {
    count.textContent = 'A análise da amostra não foi concluída. Tente novamente.';
    status.textContent = count.textContent;
    findings.replaceChildren(paragraph(count.textContent));
  } finally {
    run.disabled = false;
  }
});
