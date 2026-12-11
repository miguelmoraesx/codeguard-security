# Modelo de ameaças — CodeGuard 3.0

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
| TM-01 | DoS | Payload ou rajada bloqueia o event loop | Limite padrão de 512 KiB, rate limit, fila limitada, workers, timeout | Médio em uma única instância |
| TM-02 | Information disclosure | Segredo aparece no relatório/log | Evidências ilustrativas sem reproduzir código; logs não recebem body | Nomes de arquivo permanecem nos metadados exportados |
| TM-03 | Tampering | JSON/tipo/nome malformado altera fluxo | Schema manual estrito e allowlists | Baixo |
| TM-04 | Elevation | Path traversal lê arquivo do host | Lista fechada de rotas para os recursos estáticos da interface | Baixo |
| TM-05 | Spoofing | Host/X-Forwarded-For influencia roteamento | Base fixa; proxy headers ignorados | Baixo |
| TM-06 | XSS | Evidência vira HTML executável | Renderização por nós de texto e `textContent`; CSP sem inline scripts | Baixo |
| TM-07 | Repudiation | Erro não pode ser correlacionado | `X-Request-Id` e logs JSON | Baixo |
| TM-08 | Information disclosure | Métricas revelam operação | Bind restrito ao loopback e validação de host/origem | Outros processos locais continuam dentro da fronteira de confiança |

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

O perfil suportado é local, com `127.0.0.1` por padrão. A configuração rejeita bind público. Disponibilizar a aplicação a outros usuários exigiria mudanças e nova validação, incluindo TLS, autenticação, limites de uso e proteção das métricas. Os riscos residuais acima são estimativas qualitativas para esse perfil, não certificação de segurança.
