# Política de segurança

## Escopo suportado

O CodeGuard 3.0 opera em loopback e apoia a revisão humana de código. Consulte o [modelo de ameaças](docs/THREAT_MODEL.md) para detalhes e limitações.

## Relatar uma vulnerabilidade

Não abra uma issue pública com segredos, payloads destrutivos ou dados pessoais. Envie uma descrição privada ao proprietário do repositório contendo:

- componente e versão afetados;
- pré-condições e impacto observado;
- passos mínimos e seguros de reprodução;
- evidência redigida;
- sugestão de correção, quando disponível.

## Princípios de teste

Teste somente ambientes que você controla ou para os quais possui autorização explícita. Não execute indisponibilidade deliberada, persistência, exfiltração, captura de credenciais de terceiros ou expansão de escopo.

## Implantação

Para qualquer uso além de `127.0.0.1`, utilize TLS, autenticação, rate limiting compartilhado, métricas protegidas e isolamento em container/processo com limites de recursos.
