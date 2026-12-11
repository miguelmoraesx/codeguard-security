# Threat model — CodeGuard 2.0

## Ativos e fronteiras de confiança

```text
Arquivo/trecho não confiável
          │
          ▼
 Navegador ── JSON/HTTP ──► Servidor local
                                │ validação, rate limit, fila
                                ▼
                         Pool de worker threads
                                │
                                ▼
                         Motor de regras puro
```

Ativos protegidos: disponibilidade do serviço, código submetido, integridade do relatório, memória do processo e host local. O código analisado é entrada hostil e nunca deve ser executado.

## Ameaças priorizadas — STRIDE

| ID | Categoria | Cenário | Controle implementado | Risco residual |
|---|---|---|---|---|
| TM-01 | DoS | Payload ou rajada bloqueia o event loop | 512 KB, rate limit, fila limitada, workers, timeout | Médio em uma única instância |
| TM-02 | Information disclosure | Segredo aparece no relatório/log | Redação antes da resposta; logs não recebem body | Baixo; novas regras devem preservar redação |
| TM-03 | Tampering | JSON/tipo/nome malformado altera fluxo | Schema manual estrito e allowlists | Baixo |
| TM-04 | Elevation | Path traversal lê arquivo do host | Allowlist fechada de quatro assets | Baixo |
| TM-05 | Spoofing | Host/X-Forwarded-For influencia roteamento | Base fixa; proxy headers ignorados | Baixo |
| TM-06 | XSS | Evidência vira HTML executável | `escapeHtml`, CSP sem inline scripts | Baixo |
| TM-07 | Repudiation | Erro não pode ser correlacionado | `X-Request-Id` e logs JSON | Baixo |
| TM-08 | Information disclosure | Métricas revelam operação | Bind local por padrão | Médio se publicado sem gateway |

## Attack tree de indisponibilidade

```text
Indisponibilizar análise
├── Enviar muitas requisições → rate limit
├── Encher fila → queue limit + 503
├── Enviar corpo grande → Content-Length/stream limit + 413
├── Induzir regex custosa → worker isolado + timeout
└── Abrir conexão lenta → headers/request timeout
```

## Premissas de implantação

O padrão `127.0.0.1` é adequado para demonstração. Uma publicação real deve usar proxy TLS, autenticação, rate limit compartilhado (por exemplo Redis), métricas protegidas e múltiplas réplicas stateless.
