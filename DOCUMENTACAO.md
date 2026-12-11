# CodeGuard — documentação do projeto

## 1. Identificação

**Trilha:** 2 — CodeGuard  
**Versão:** 3.0.0

**Equipe:** Miguel Oliveira Moraes de Souza; Gabriel Assis da Silva; Pedro Henrique Belota Gadelha; Adrian Batista Pereira.

## 2. Problema e proposta

Equipes pequenas frequentemente não têm SAST ou um processo consistente de revisão segura. Falhas simples — segredos no repositório, saída sem codificação, SQL concatenado ou rotas sem autenticação — podem sobreviver até produção. O CodeGuard recebe um arquivo ou trecho, aplica regras transparentes, prioriza os sinais e ensina a correção.

O protótipo cobre diretamente Projeto e Desenvolvimento de Código Seguro e Segurança de Aplicações Web; relaciona Segurança de Redes ao observar endpoints e exposição da aplicação.

## 3. Requisitos atendidos

| Requisito do enunciado | Implementação |
|---|---|
| Leitura/upload de código | Seletor de arquivo e editor de texto |
| Regras simples | Motor determinístico com 12 verificações |
| Exibição de achados | Cards priorizados e filtros por severidade |
| Descrição e correção | Título, evidência ilustrativa, CWE/OWASP e recomendação |
| Segredo hardcoded | CG001 |
| Senha em texto puro | CG002 |
| Rota sem proteção | CG011 |
| Entrada/saída insegura e XSS | CG003 e CG010 |
| Autenticação/autorização | CG011 |
| Validação insuficiente/injeção | CG004 e CG005 |

## 4. Arquitetura

```text
Navegador (HTML/CSS/JS)
       │ POST /api/analyze (JSON, máx. 512 KB)
       ▼
Servidor HTTP Node.js ── valida, limita taxa e controla fila
       │
       ▼
Pool de workers ── isola CPU e aplica timeout
       │
       ▼
Motor de regras ── detecta linguagem e produz evidência ilustrativa
       │
       ▼
Relatório JSON ── resumo, score, achados, CWE/OWASP e correções
```

Nenhum código submetido é executado ou persistido. O analisador trabalha em memória, usa workers isolados e o servidor é limitado ao endereço local.

## 5. Metodologia e severidade

Cada regra possui uma hipótese, um padrão observável, uma confiança e uma consequência. A severidade usa quatro níveis:

- **Crítica:** pode facilitar comprometimento direto de credenciais, dados ou execução.
- **Alta:** risco relevante de acesso indevido ou exploração web.
- **Média:** configuração ou primitiva fraca que aumenta a exposição.
- **Baixa:** melhoria de defesa em profundidade (reservada para evolução).

O dashboard apresenta contagens do motor por categoria e severidade. A API conserva o índice heurístico antigo por compatibilidade. Esse índice não é exibido no painel.

## 6. Catálogo de regras

| ID | Padrão | Severidade | Referência |
|---|---|---:|---|
| CG001 | Segredo hardcoded | Crítica | CWE-798 |
| CG002 | Senha no código | Alta | CWE-259 |
| CG003 | `innerHTML`/`document.write` | Alta | CWE-79 |
| CG004 | `eval`/`exec` | Crítica | CWE-95 |
| CG005 | SQL concatenado | Crítica | CWE-89 |
| CG006 | MD5/SHA-1 | Média | CWE-327 |
| CG007 | Aleatoriedade previsível | Alta | CWE-338 |
| CG008 | CORS curinga | Média | CWE-942 |
| CG009 | Debug habilitado | Média | CWE-489 |
| CG010 | Superglobal PHP enviada à saída | Alta | CWE-79 |
| CG011 | Rota sem middleware de acesso | Alta | CWE-862 |
| CG012 | Corpo de requisição usado em operação de escrita | Alta | CWE-915 |

## 7. Controles do próprio CodeGuard

- validação de tipo, tamanho, nome e conteúdo da requisição;
- limite de 512 KB no corpo HTTP e 500 mil caracteres no código;
- Content Security Policy restritiva, bloqueio de framing, MIME sniffing e permissões sensíveis;
- evidências ilustrativas sem reproduzir o texto analisado;
- renderização de valores por nós de texto;
- sem bibliotecas de terceiros e, portanto, sem cadeia externa de dependências no protótipo;
- sem armazenamento, login ou exposição em rede: reduz dados e superfície de ataque.
- rate limiting, fila limitada, timeout, request ID e observabilidade local;
- allowlist de assets e timeouts de conexão para reduzir abuso de recursos.

## 8. Testes e critérios de aceite

| Caso | Resultado esperado |
|---|---|
| Arquivo `vulneravel.js` | Detectar segredo, senha, SQL, XSS, aleatoriedade e rota |
| Arquivo `corrigido.js` | Não detectar os padrões cobertos |
| Segredo encontrado | Evidência não devolve o valor original |
| Rota com `authenticate` | CG011 não é emitido |
| Entrada vazia | API responde 400 com mensagem segura |
| Corpo maior que o limite | API responde 413 |

Execute `npm test` para os testes unitários e de integração e `npm run test:coverage` para conferir a cobertura da implementação.


## 9. Limitações e próximos passos

O motor faz correspondência de padrões por linha, sem AST nem fluxo de dados. Assim, pode perder vulnerabilidades distribuídas em várias funções ou sinalizar usos seguros. Evoluções naturais: parsers por linguagem, configuração de regras, formato SARIF, supressões justificadas, análise de repositório e integração CI — mantendo revisão humana.

## 10. Uso ético

Este projeto analisa somente código fornecido voluntariamente pelo usuário em ambiente local. Não realiza varredura, exploração, crawling ou envio de tráfego a alvos. O arquivo vulnerável incluído é sintético e serve apenas para demonstração acadêmica.
