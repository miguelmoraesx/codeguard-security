# CodeGuard 3.0

Workspace local de revisão de código orientada à segurança, desenvolvido para a trilha **CodeGuard** da disciplina Segurança Aplicada e Privacidade.

## Equipe

- Miguel Oliveira Moraes de Souza
- Gabriel Assis da Silva
- Pedro Henrique Belota Gadelha
- Adrian Batista Pereira

## Executar

Use Node.js 22 ou superior para executar a aplicação e a suíte principal. O runtime usa somente módulos nativos.

```bash
npm start
```

Acesse `http://127.0.0.1:3000`. Para validar a implementação:

```bash
npm test
```

Comandos de verificação na raiz do projeto

```bash
npm run build
npm run test:coverage
```

## O que o protótipo entrega

- Landing com uma ilustração original e exemplo executado pelo motor local.
- Workspace para JavaScript, Python e PHP com realce de sintaxe, abas, seleção de linha e arraste de até oito arquivos de texto.
- Doze regras interpretáveis, com severidade, confiança, localização, evidência ilustrativa, CWE/OWASP e orientação de correção.
- Resultados com pesquisa, filtros, distribuições reais, paginação, navegação até a linha e exportação JSON. A impressão cobre a vista atual.
- Processamento em memória, fila limitada, cancelamento, prazo, limite de taxa e indicadores de resultado parcial.
- Health, prontidão, métricas, logs JSON e IDs de correlação.
- Corpus com casos rotulados, testes automatizados e workflow de CI.

## Escopo e segurança

O CodeGuard indica padrões para revisão humana. Resultados podem conter falsos positivos e falsos negativos. O servidor usa loopback por padrão, limita o corpo HTTP a 512 KiB e processa o código como texto, em memória. A evidência no relatório descreve o padrão da regra. Os nomes de arquivo fazem parte dos metadados exportados. O navegador conserva o código enquanto a sessão está aberta.

Consulte [DOCUMENTACAO.md](DOCUMENTACAO.md) para requisitos, arquitetura, metodologia, regras, roteiro de demonstração e divisão sugerida da apresentação.

## Documentos do projeto

- [Documentação acadêmica](DOCUMENTACAO.md)
- [Contrato HTTP](docs/API.md)
- [Modelo de ameaças](docs/THREAT_MODEL.md)
- [Política de segurança](SECURITY.md)

## Configuração

As opções estão em [.env.example](.env.example). Exporte as variáveis no shell para usá-las. Por exemplo, `PORT=3100 npm start` usa a porta 3100. Reinicie o processo após editar os arquivos estáticos. O perfil validado é local.
