# API local do CodeGuard

A aplicação serve HTTP em `127.0.0.1:3000` por padrão. As chamadas JSON usam a mesma origem da interface. A API opera sem contas, sessões, persistência ou URLs de relatórios.

| Método | Rota | Resposta |
|---|---|---|
| GET, HEAD | `/`, `/index.html`, `/app.js`, `/styles.css`, `/landing.js`, `/landing.css`, `/workspace.css`, `/session-state.js`, `/guard-core.webp` | Interface e recursos da lista permitida |
| GET, HEAD | `/api/health` | Versão, uptime e estado do pool |
| GET, HEAD | `/api/ready` | 200 quando há worker pronto. 503 durante indisponibilidade |
| GET, HEAD | `/api/rules` | Catálogo de regras e limites da entrada |
| GET, HEAD | `/api/metrics` | Contadores agregados e duração média por processo |
| POST | `/api/analyze` | Relatório de um arquivo ou trecho |

Envie um objeto JSON com `code` obrigatório, `filename` opcional e `language` opcional. O nome padrão é `trecho.txt`. Os valores de linguagem são `auto`, `javascript`, `python` e `php`. Extensões aceitas incluem JS, MJS, CJS, TS, PY, PHP e TXT. Com `auto`, textos sem extensão reconhecida pelo motor são tratados como JavaScript. Envie texto UTF-8. O padrão de 512 KiB incide sobre todo o JSON, incluindo metadados e escapes, e o limite de código é de 500 mil unidades UTF-16.

```sh
curl --fail-with-body http://127.0.0.1:3000/api/analyze \
  -H 'Content-Type: application/json' \
  --data '{"filename":"exemplo.js","code":"const marcador = 1;"}'
```

`meta` descreve o arquivo, linguagem, duração e abrangência. `summary` agrega sinais observados. `findings` contém ocorrências priorizadas, com categoria, posição, indicação da regra e remediação. A evidência é um padrão ilustrativo da regra. `meta.partial` sinaliza saída truncada ou linhas ignoradas. O índice, quando disponível, é heurístico. Não use a ausência de achados como certificação.

| Status | Condição |
|---:|---|
| 400 | Entrada inválida ou fora do contrato |
| 403 | Host ou origem incompatível com uso local |
| 404 | Rota desconhecida |
| 405 | Método incorreto. Consulte `Allow` |
| 413 | Limite de corpo ou código |
| 415 | Tipo de conteúdo ou codificação HTTP não aceitos |
| 429 | Cota de análise atual. Consulte `Retry-After` |
| 500 | Falha interna com mensagem genérica |
| 503 | Fila cheia, worker indisponível ou serviço encerrando |
| 504 | Prazo da análise excedido, incluindo fila |

`X-Request-Id` correlaciona respostas e logs. `Server-Timing` separa o tempo do handler até a resposta (`analysis`, incluindo fila) e o tempo do motor (`scan`). O navegador agrega arquivos com requisições sequenciais de um arquivo por vez.

A landing (`/`), o editor (`/#analisar`) e os resultados (`/#resultados`) são vistas do mesmo documento. Fragmentos e identificadores da sessão ficam no cliente. Filtros, código e nomes de arquivos não são adicionados às URLs. O histórico volta à vista anterior sem perder a sessão. Recarregar a página reinicia a sessão. Não há leitura remota de relatórios por ID.
