function ruleCases(rule, cases) {
  return cases.map(([name, filename, code, expectedLine, knownLimit = false]) => ({
    rule, name, filename, code, expectedLine, knownLimit
  }));
}

// All snippets are inert text and all credential placeholders are synthetic.
export const corpus = [
  ...ruleCases('CG001', [
    ['literal JS', 'case.js', 'const api_key = "literal-de-teste";', 1],
    ['objeto com chave citada', 'case.ts', 'const config = { "apiKey": "chave-sintetica" };', 1],
    ['atribuição PHP', 'case.php', '<?php\n$clientSecret = "valor-de-teste";', 2],
    ['variável Python', 'case.py', 'TOKEN = "somente-teste"', 1],
    ['valor externo', 'case.js', 'const api_key = process.env.API_KEY;', null],
    ['comentário em bloco', 'case.js', '/*\nconst token = "somente-teste";\n*/', null],
    ['texto citado', 'case.js', 'const instructions = \'const token = "somente-teste";\';', null],
    ['credencial montada', 'case.js', 'const token = ["valor-", "composto"].join("");', 1, true]
  ]),
  ...ruleCases('CG002', [
    ['atribuição JS', 'case.js', 'const dbPassword = "teste";', 1],
    ['atribuição Python', 'case.py', '# linha de contexto\nPASSWORD = "teste"', 2],
    ['aspas escapadas', 'case.php', '<?php\n$senha = "val\\"or";', 2],
    ['senha buscada fora', 'case.py', 'password = get_secret()', null],
    ['comentário', 'case.js', '// const password = "somente-teste";', null],
    ['campo só para rótulo', 'case.js', 'const passwordLabel = "Senha da conta";', null],
    ['credencial construída', 'case.py', 'password = "_".join(("pass", "demo"))', 1, true]
  ]),
  ...ruleCases('CG003', [
    ['inserção DOM', 'case.js', 'panel.innerHTML = incoming;', 1],
    ['inserção DOM adjacente', 'case.ts', 'panel.insertAdjacentHTML("beforeend", incoming);', 1],
    ['HTML comparado', 'case.js', 'if (panel.innerHTML === incoming) renderText();', null],
    ['API de texto', 'case.js', 'panel.textContent = incoming;', null],
    ['instruções em string', 'case.js', 'const help = "painel.innerHTML = dado";', null],
    ['HTML sanitizado previamente', 'case.js', 'panel.innerHTML = DOMPurify.sanitize(incoming);', null, true],
    ['propriedade calculada', 'case.js', 'panel["innerHTML"] = incoming;', 1, true]
  ]),
  ...ruleCases('CG004', [
    ['eval em JS', 'case.js', 'const result = eval(input);', 1],
    ['eval em PHP', 'case.php', '<?php eval($expression);', 1],
    ['exec em Python', 'case.py', 'exec(expression)', 1],
    ['construtor de função', 'case.js', 'const f = new Function(input);', 1],
    ['exec de expressão regular', 'case.js', 'const match = pattern.exec(input);', null],
    ['função segura', 'case.js', 'const result = JSON.parse(input);', null],
    ['string tripla em Python', 'case.py', 'note = """\nexec(expression)\n"""', null],
    ['chamada por alias', 'case.js', 'const run = eval;\nrun(input);', 2, true]
  ]),
  ...ruleCases('CG005', [
    ['SQL concatenado JS', 'case.js', 'conn.query("SELECT name FROM records WHERE id=" + id);', 1],
    ['SQL interpolado JS', 'case.js', 'conn.query(`SELECT name FROM records WHERE id=${id}`);', 1],
    ['SQL concatenado PHP', 'case.php', '<?php $q = "SELECT name FROM records WHERE id=" . $id;', 1],
    ['SQL concatenado Python', 'case.py', 'cursor.execute("DELETE FROM records WHERE id=" + record_id)', 1],
    ['parâmetro vinculado', 'case.py', 'cursor.execute("SELECT name FROM records WHERE id=?", (record_id,))', null],
    ['rótulo sem SQL', 'case.js', 'const title = "Selected items: " + count;', null],
    ['SQL construído por f-string', 'case.py', 'cursor.execute(f"SELECT name FROM records WHERE id={record_id}")', 1, true]
  ]),
  ...ruleCases('CG006', [
    ['hash MD5 JS', 'case.js', 'const digest = crypto.createHash("md5");', 1],
    ['hash SHA-1 Python', 'case.py', 'digest = hashlib.sha1(raw)', 1],
    ['hash SHA-1 PHP', 'case.php', '<?php $digest = sha1($raw);', 1],
    ['hash SHA-256', 'case.js', 'const digest = crypto.createHash("sha256");', null],
    ['comentário sem efeito', 'case.py', '# hashlib.md5(raw)', null],
    ['algoritmo indireto', 'case.js', 'const algorithm = "md5";\nconst digest = crypto.createHash(algorithm);', 2, true]
  ]),
  ...ruleCases('CG007', [
    ['token JS', 'case.js', 'const sessionToken = Math.random();', 1],
    ['nonce Python', 'case.py', 'nonce = random.randint(1, 9999)', 1],
    ['fonte criptográfica', 'case.py', 'nonce = secrets.token_hex(16)', null],
    ['gerador para jogo', 'case.js', 'const dice = Math.random();', null],
    ['uso sensível indireto', 'case.js', 'const value = Math.random();\nstoreToken(value);', 1, true]
  ]),
  ...ruleCases('CG008', [
    ['opção CORS JS', 'case.js', 'const options = { origin: "*" };', 1],
    ['cabeçalho PHP', 'case.php', '<?php header("Access-Control-Allow-Origin: *");', 1],
    ['opção Python', 'case.py', 'CORS_ORIGINS = "*"', 1],
    ['origem específica', 'case.js', 'const options = { origin: config.allowedOrigin };', null],
    ['cabeçalho comentado', 'case.php', '<?php // header("Access-Control-Allow-Origin: *");', null],
    ['cabeçalho composto', 'case.js', 'const allowed = "*";\nsetHeader("Access-Control-Allow-Origin", allowed);', 2, true]
  ]),
  ...ruleCases('CG009', [
    ['config JS', 'case.js', 'const settings = { debug: true };', 1],
    ['config Python', 'case.py', 'DEBUG = True', 1],
    ['config PHP', 'case.php', '<?php ini_set("display_errors", "1");', 1],
    ['depuração desligada', 'case.js', 'const settings = { debug: false };', null],
    ['flag externa', 'case.py', 'DEBUG = settings.get("debug")', null]
  ]),
  ...ruleCases('CG010', [
    ['echo direto', 'case.php', '<?php echo $_GET["name"];', 1],
    ['print com parênteses', 'case.php', '<?php\nprint($_POST["label"]);', 2],
    ['texto codificado', 'case.php', '<?php echo htmlspecialchars($_GET["name"], ENT_QUOTES);', null],
    ['texto fixo', 'case.php', '<?php echo "Bom dia";', null],
    ['saída por variável intermediária', 'case.php', '<?php\n$name = $_GET["name"];\necho $name;', 3, true]
  ]),
  ...ruleCases('CG011', [
    ['rota sensível direta', 'case.js', 'app.get("/admin", adminPage);', 1],
    ['novo dado sem proteção local', 'case.js', 'router.post("/records", createRecord);', 1],
    ['menção de auth interna', 'case.js', 'app.get("/admin", (req, res) => checkNote("authenticate"));', 1],
    ['middleware explícito', 'case.js', 'app.get("/admin", authenticate, adminPage);', null],
    ['rota pública de leitura', 'case.js', 'app.get("/health", statusPage);', null],
    ['rota pública de cadastro', 'case.js', 'router.post("/register", register);', null],
    ['middleware global legítimo', 'case.js', 'router.use(authenticate);\nrouter.get("/admin", adminPage);', null, true],
    ['caminho sensível variável', 'case.js', 'router.get(adminPath, adminPage);', 1, true]
  ]),
  ...ruleCases('CG012', [
    ['corpo direto para modelo', 'case.js', 'await User.create(req.body);', 1],
    ['opção de inserção Prisma', 'case.ts', 'await prisma.user.create({ data: request.body });', 1],
    ['lista de campos escolhida', 'case.js', 'await User.create({ email: req.body.email });', null],
    ['objeto validado', 'case.js', 'const input = schema.parse(req.body);\nawait User.create(input);', null],
    ['corpo copiado indiretamente', 'case.js', 'const input = req.body;\nawait User.create(input);', 2, true]
  ])
];
