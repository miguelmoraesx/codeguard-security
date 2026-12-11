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

O perfil suportado é local e a configuração rejeita bind público. Disponibilizar o serviço em rede exige adaptação e nova validação, incluindo TLS, autenticação, rate limiting compartilhado, métricas protegidas e isolamento com limites de recursos.
