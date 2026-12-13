# Arquitetura proposta

O produto completo terá dois planos separados:

1. **Plano de controle:** descobre endpoints do jogo, mede caminhos diretos e via relays, calcula o melhor caminho e acompanha degradações.
2. **Plano de dados:** encapsula apenas o tráfego do jogo até um relay escolhido e garante restauração automática das regras locais.

## Componentes

- `agent`: processo local responsável por telemetria, seleção e ciclo de vida da sessão.
- `classifier`: associa conexões ao executável do Arena Breakout Infinite e aos endpoints observados.
- `probe`: mede latência, jitter e perda por caminho.
- `selector`: aplica política de pontuação com histerese para evitar trocas constantes.
- `tunnel`: futura camada WireGuard/QUIC entre agente e relay.
- `relay`: nó regional que encaminha pacotes até o servidor do jogo.
- `control-plane`: futura API de inventário, saúde e autorização de relays.

## Limite do MVP atual

O código atual mede conexões TCP até endpoints configurados e recomenda o melhor destino. Ele não promete reduzir latência sozinho: o ganho real só existe quando um relay oferece um caminho de rede melhor que a rota direta do provedor.

Antes de adicionar captura ou redirecionamento, precisamos observar legalmente os destinos acessados pelo cliente durante uma partida e validar protocolo, portas e regiões. Não é necessário inspecionar ou modificar o conteúdo dos pacotes.

## Próximas fatias

1. Descoberta passiva dos endpoints do jogo e exportação para configuração local.
2. Probe UDP autenticado entre agente e relays próprios.
3. Relay mínimo em uma VPS próxima ao servidor do jogo.
4. Túnel com roteamento somente dos IPs/portas do jogo.
5. Histerese, failover, watchdog e restauração garantida da rede.
6. Interface local para iniciar/parar sessão e visualizar métricas.
