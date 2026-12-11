import { findLiteralEnd, SUPPORTED_LANGUAGES } from './source-lines.js';

const JS = 'javascript';
const PY = 'python';
const PHP = 'php';
const A01 = 'A01:2021 – Broken Access Control';
const A02 = 'A02:2021 – Cryptographic Failures';
const A03 = 'A03:2021 – Injection';
const A05 = 'A05:2021 – Security Misconfiguration';
const A07 = 'A07:2021 – Identification and Authentication Failures';

function syntax(pattern, prerequisite) {
  return ({ structural }) => {
    if (prerequisite && !prerequisite.test(structural)) return null;
    return pattern.exec(structural)?.index ?? null;
  };
}

const dynamicCode = {
  [JS]: syntax(/(?<![.\w])(?:\beval\s*\(|\bnew\s+Function\s*\()/),
  [PY]: syntax(/(?<![.\w])\b(?:eval|exec)\s*\(/),
  [PHP]: syntax(/\beval\s*\(/i)
};

function text(pattern, { startsAtLiteral = false } = {}) {
  const search = new RegExp(pattern.source, `${pattern.flags}g`);
  return line => {
    search.lastIndex = 0;
    for (let match = search.exec(line.text); match; match = search.exec(line.text)) {
      if (/\S/.test(line.structural.charAt(match.index)) ||
          (startsAtLiteral && line.literals.has(match.index))) return match.index;
    }
    return null;
  };
}

function assignment(names, minimum) {
  const key = String.raw`(?:["'](?:${names})["']|\b(?:${names})\b)`;
  const value = String.raw`(?:"(?:[^"\\]|\\.){${minimum},}"|'(?:[^'\\]|\\.){${minimum},}')`;
  const basic = text(new RegExp(String.raw`${key}\s*[:=]\s*${value}`, 'i'), { startsAtLiteral: true });
  const typeName = String.raw`[A-Z_a-z$][\w.$]{0,63}(?:\s*\|\s*[A-Z_a-z$][\w.$]{0,63})?`;
  const separator = String.raw`(?:=|:(?:\s*${typeName}\s*=)?)`;
  const typed = text(new RegExp(String.raw`${key}\s*${separator}\s*${value}`, 'i'), { startsAtLiteral: true });
  return (line, language) => language === PHP ? basic(line) : typed(line);
}

const htmlSink = syntax(/(?:\.(?:innerHTML|outerHTML)\s*\+?=(?!=|>)|\bdocument\.writeln?\s*\(|\.insertAdjacentHTML\s*\(|\bdangerouslySetInnerHTML\s*=\s*\{)/);
const bracketHtmlSink = text(/\[\s*(["'])(?:innerHTML|outerHTML)\1\s*\]\s*\+?=(?!=|>)/);

function unsafeHtml(line) {
  const direct = htmlSink(line);
  if (!line.structural.includes('[')) return direct;
  const computed = bracketHtmlSink(line);
  if (computed === null) return direct;
  return direct === null ? computed : Math.min(direct, computed);
}

const standardSql = text(/["'`](?:SELECT\b[^"'`]{0,240}\bFROM\b|INSERT\s+INTO\b|UPDATE\b[^"'`]{0,240}\bSET\b|DELETE\s+FROM\b)[^"'`]{0,240}?(?:["'`]\s*(?:\+\s*[\w$]|\.\s*\$)|\$\{)/i,
  { startsAtLiteral: true });
const pythonFormatLiteral = /(?<![\w])(?:fr|rf|f)("""|'''|["'])/gi;
const sqlStatement = /^\s*(?:SELECT\b[^;]{0,240}\bFROM\b|INSERT\s+INTO\b|UPDATE\b[^;]{0,240}\bSET\b|DELETE\s+FROM\b)/i;
const interpolationStart = /\{+/g;

function interpolatedPythonSql(line) {
  pythonFormatLiteral.lastIndex = 0;
  for (const match of line.text.matchAll(pythonFormatLiteral)) {
    const start = match.index + match[0].length;
    const delimiter = match[1];
    if (!line.literals.has(start - delimiter.length)) continue;
    const end = findLiteralEnd(line.text, start, delimiter);
    if (end === -1) continue;
    const body = line.text.slice(start, end);
    if (!sqlStatement.test(body)) continue;
    const lastClosingBrace = body.lastIndexOf('}');
    for (const prefix of body.matchAll(interpolationStart)) {
      const expression = prefix.index + prefix[0].length;
      // Even groups are escaped braces. An odd group can open a replacement field.
      if (prefix[0].length % 2 === 1 && lastClosingBrace > expression && body[expression] !== '}') {
        return match.index;
      }
    }
  }
  return null;
}

function unsafeSql(line, language) {
  const standard = standardSql(line);
  if (language !== PY) return standard;
  const formatted = interpolatedPythonSql(line);
  if (formatted === null) return standard;
  return standard === null ? formatted : Math.min(standard, formatted);
}

const route = /\b(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*(["'])(\/[^"'\s]{0,180})\2\s*,/i;
const sensitiveSegment = /\/(?:admin|account|accounts|users|profile|billing|private|settings|internal)(?=\/|$)/i;
const publicWrite = /^\/(?:api\/)?(?:login|register|signup|health)(?:\/|$)/i;
const namedMiddleware = /^\s*(?:auth|authenticate|authorize|isAdmin|requireLogin|protect)(?:\s*\([^()]*\))?\s*,/i;

function unprotectedRoute(line) {
  const declaration = route.exec(line.text);
  if (!declaration || line.structural.charAt(declaration.index) === ' ') return null;
  const [, method, , path] = declaration;
  const candidate = sensitiveSegment.test(path) ||
    (method.toLowerCase() !== 'get' && !publicWrite.test(path));
  const startOfArgs = declaration.index + declaration[0].length;
  if (!candidate || namedMiddleware.test(line.text.slice(startOfArgs))) return null;
  return declaration.index;
}

const secretNames = 'api[_-]?key|(?:(?:app|jwt|client|access|auth|reset|session)[_-]?)?(?:secret|token)|private[_-]?key';
const passwordNames = '(?:db[_-]?|admin[_-]?|user[_-]?)?(?:password|passwd|senha)';

export const RULES = [
  {
    id: 'CG001', title: 'Segredo possivelmente exposto no código',
    category: 'Credenciais', severity: 'critical', confidence: 'alta', cwe: 'CWE-798', owasp: A07,
    languages: SUPPORTED_LANGUAGES, find: assignment(secretNames, 8),
    evidence: 'credencial = "••••••••"',
    description: 'Um nome associado a segredos recebe um valor literal.',
    rationale: 'O valor pode ser recuperado de cópias do código e do histórico caso seja uma credencial ativa.',
    recommendation: 'Remova o valor do código, revogue a credencial se for real e carregue sua substituta de um cofre de segredos ou variável de ambiente.'
  },
  {
    id: 'CG002', title: 'Senha em texto puro no código',
    category: 'Credenciais', severity: 'high', confidence: 'alta', cwe: 'CWE-259', owasp: A07,
    languages: SUPPORTED_LANGUAGES, find: assignment(passwordNames, 1),
    evidence: 'senha = "••••••••"',
    description: 'Uma variável ou propriedade de senha recebe texto diretamente.',
    rationale: 'O valor pode ser reutilizado por quem tem acesso ao código se a senha estiver ativa.',
    recommendation: 'Use cofre de segredos para senhas de serviço. Para senhas de usuários, armazene um hash de senha com salt e verifique com uma biblioteca adequada.'
  },
  {
    id: 'CG003', title: 'Renderização de HTML exige revisão',
    category: 'Saída web', severity: 'high', confidence: 'média', cwe: 'CWE-79', owasp: A03,
    languages: [JS], find: unsafeHtml,
    evidence: 'Inserção de HTML por uma API do DOM',
    description: 'Uma API interpreta parte do conteúdo como HTML.',
    rationale: 'A origem do conteúdo determina se existe risco de XSS. A regra localiza a operação, sem verificar todo o fluxo.',
    recommendation: 'Use textContent para texto. Se HTML for indispensável, sanitize o conteúdo com uma biblioteca apropriada e mantenha a proteção contextual.'
  },
  {
    id: 'CG004', title: 'Execução dinâmica de código',
    category: 'Execução dinâmica', severity: 'critical', confidence: 'média', cwe: 'CWE-95', owasp: A03,
    languages: SUPPORTED_LANGUAGES,
    find: (line, language) => dynamicCode[language](line),
    evidence: 'Interpretador de código chamado diretamente',
    description: 'Uma chamada pode interpretar texto como código.',
    rationale: 'Se o valor atravessa uma fronteira de confiança, pode ganhar as permissões do processo que o interpreta.',
    recommendation: 'Substitua avaliação dinâmica por parsing explícito de dados e seleção entre operações permitidas.'
  },
  {
    id: 'CG005', title: 'Consulta SQL construída dinamicamente',
    category: 'Validação e injeção', severity: 'critical', confidence: 'média', cwe: 'CWE-89', owasp: A03,
    languages: SUPPORTED_LANGUAGES,
    find: unsafeSql,
    evidence: 'Instrução SQL com concatenação ou interpolação',
    description: 'Um literal com forma de instrução SQL é combinado com outro valor.',
    rationale: 'Se a consulta for executada e o valor externo chegar sem parametrização, pode mudar o significado da instrução.',
    recommendation: 'Vincule valores como parâmetros do driver. Para identificadores dinâmicos, use um conjunto explícito de nomes permitidos.'
  },
  {
    id: 'CG006', title: 'Hash criptográfico fraco em uso',
    category: 'Criptografia', severity: 'medium', confidence: 'alta', cwe: 'CWE-327', owasp: A02,
    languages: SUPPORTED_LANGUAGES,
    find: text(/(?:\bcreateHash\s*\(\s*["'](?:md5|sha1)["']|\bhashlib\.(?:md5|sha1)\s*\(|\b(?:md5|sha1)\s*\()/i),
    evidence: 'Chamada de hash com MD5 ou SHA-1',
    description: 'Uma chamada usa MD5 ou SHA-1.',
    rationale: 'Essas funções são inadequadas quando a aplicação depende de resistência a colisões. O uso para checksum operacional merece triagem contextual.',
    recommendation: 'Use SHA-256 ou superior conforme o requisito de integridade. Para senhas, use uma função específica como Argon2id.'
  },
  {
    id: 'CG007', title: 'Gerador não criptográfico em valor sensível',
    category: 'Criptografia', severity: 'high', confidence: 'média', cwe: 'CWE-338', owasp: A02,
    languages: [JS, PY],
    find: syntax(/\b(?:[\w$]*(?:token|nonce|secret|otp|session[_-]?id|verification[_-]?code)|senha)\s*[:=]\s*[^;]{0,100}?(?:Math\.random|random\.random|random\.randint|random\.choice)\s*\(/i,
      /(?:Math|random)\./i),
    evidence: 'Valor sensível derivado de um gerador não criptográfico',
    description: 'Um nome que sugere token, nonce ou outro identificador sensível recebe um valor derivado de PRNG comum.',
    rationale: 'Um gerador de uso geral pode ser previsível para fluxos que dependem de aleatoriedade secreta.',
    recommendation: 'Use uma fonte criptográfica apropriada, como node:crypto, Web Crypto ou secrets em Python.'
  },
  {
    id: 'CG008', title: 'CORS configurado com origem curinga',
    category: 'Configuração web', severity: 'medium', confidence: 'média', cwe: 'CWE-942', owasp: A05,
    languages: SUPPORTED_LANGUAGES,
    find: text(/(?:["']Access-Control-Allow-Origin["']?\s*[:,]\s*["']?\*|\borigin\s*:\s*["']\*["']|\bCORS_ORIGINS\s*=\s*["']\*["'])/i,
      { startsAtLiteral: true }),
    evidence: 'Política CORS com origem *',
    description: 'A configuração permite leitura por qualquer origem em um contexto CORS compatível.',
    rationale: 'Uma origem curinga pode ser apropriada para dados públicos. Dados privados exigem uma política específica.',
    recommendation: 'Restrinja origens nos endpoints que manipulam dados privados e revise o uso de credenciais.'
  },
  {
    id: 'CG009', title: 'Modo de depuração habilitado no código',
    category: 'Configuração web', severity: 'medium', confidence: 'média', cwe: 'CWE-489', owasp: A05,
    languages: SUPPORTED_LANGUAGES,
    find: text(/(?:\bdebug\s*[:=]\s*true\b|\bini_set\(\s*["']display_errors["']\s*,\s*["']?(?:1|on)\b)/i),
    evidence: 'Depuração ou exibição de erros habilitada',
    description: 'Uma configuração ativa explicitamente a depuração ou exibição de detalhes de erro.',
    rationale: 'Se estiver ativa em um ambiente compartilhado, pode revelar informações internas ou dados da requisição.',
    recommendation: 'Restrinja depuração ao ambiente local e devolva mensagens genéricas aos clientes.'
  },
  {
    id: 'CG010', title: 'Entrada enviada diretamente à saída PHP',
    category: 'Saída web', severity: 'high', confidence: 'alta', cwe: 'CWE-79', owasp: A03,
    languages: [PHP], find: syntax(/\b(?:echo|print)\s*(?:\(\s*)?\$_(?:GET|POST|REQUEST|COOKIE)\b/i),
    evidence: 'Saída PHP que recebe uma superglobal diretamente',
    description: 'echo ou print recebe dados de uma superglobal da requisição de forma direta.',
    rationale: 'O conteúdo pode ser interpretado pelo cliente quando a saída faz parte de um documento HTML.',
    recommendation: 'Valide a entrada e aplique codificação para o contexto final. Use htmlspecialchars ao inserir texto em contexto HTML apropriado.'
  },
  {
    id: 'CG011', title: 'Rota sensível sem proteção explícita visível',
    category: 'Controle de acesso', severity: 'high', confidence: 'média', cwe: 'CWE-862', owasp: A01,
    languages: [JS], find: unprotectedRoute,
    evidence: 'Declaração de rota sem middleware reconhecido na mesma linha',
    description: 'Uma rota sensível ou de escrita não tem um middleware reconhecido na mesma declaração.',
    rationale: 'Middleware global, perfis e políticas de autorização exigem revisão manual. A regra não comprova que a rota seja acessível sem autenticação.',
    recommendation: 'Verifique autenticação e autorização em cada rota. Teste acesso sem sessão, com perfil insuficiente e entre proprietários de recursos.'
  },
  {
    id: 'CG012', title: 'Corpo de requisição usado diretamente em gravação',
    category: 'Validação e injeção', severity: 'high', confidence: 'média', cwe: 'CWE-915', owasp: A01,
    languages: [JS],
    find: syntax(/\b(?:db(?:\.\w+)?|prisma\.\w+|model|repository|[A-Z]\w*)\.(?:create|update|updateMany|insertOne|insertMany|findOneAndUpdate)\s*\(\s*(?:\{\s*data\s*:\s*)?(?:req|request)\.body\b/,
      /(?:req|request)\.body\b/),
    evidence: 'Gravação em modelo com corpo da requisição como argumento',
    description: 'Uma chamada de gravação recebe o corpo HTTP diretamente, sem seleção de campos na mesma expressão.',
    rationale: 'Campos inesperados podem ser persistidos quando o schema e a autorização não impõem uma lista permitida.',
    recommendation: 'Valide o schema, verifique autorização para o objeto e construa o valor persistido a partir de campos permitidos.'
  }
];

export const publicRules = Object.freeze(RULES.map(({ find, ...metadata }) => Object.freeze(metadata)));
