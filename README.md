# Anti Lag Router

Protótipo de um direcionador de tráfego inspirado em serviços de otimização de rota, inicialmente voltado ao **Arena Breakout Infinite**.

O primeiro MVP mede endpoints configurados, calcula latência, jitter e perda aparente, e recomenda o melhor destino. Ele ainda não altera a rede do computador nem cria um túnel.

## Requisitos

- Node.js 20 ou mais recente (testado com Node.js 24)

## Executar

Edite `config/routes.example.json` ou copie-o para `config/local.json` e substitua o destino de exemplo por endpoints observados durante o jogo.

```sh
npm start -- --config config/routes.example.json
npm start -- --config config/routes.example.json --json
```

## Painel de regiões

Execute `npm run ui -- --config config/routes.example.json` e abra [o painel local](http://127.0.0.1:8787). Para usar seus próprios endpoints, informe `config/local.json` e atribua o campo `region` a cada destino TCP. A lista vem desse arquivo. Reinicie o painel após editar a configuração.

A seleção fica salva no navegador e define os destinos das sondas TCP. O matchmaking e o redirecionamento do tráfego do jogo ficam fora do painel.

## Descobrir endpoints durante uma partida

No PC Windows do jogo, instale o Wireshark com TShark e Npcap. No Gerenciador de Tarefas, aba **Detalhes**, localize o PID do executável do jogo. Abra o PowerShell e liste as interfaces:

```powershell
& "$env:ProgramFiles\Wireshark\tshark.exe" -D
```

Já dentro de uma partida, execute na pasta do projeto, trocando o PID e o número da interface de rede ativa:

```powershell
npm run --silent discover -- --pid 1234 --interface 3 --seconds 120
```

Ao terminar, o comando imprime um JSON com IP, porta, protocolo de transporte e contagem de pacotes enviados. Se o Npcap exigir privilégios de captura, abra o PowerShell como administrador. Para instalação do TShark fora do caminho padrão, use `--tshark` com o caminho completo.

A atribuição cruza os cabeçalhos observados com amostras de sockets do sistema. Conexões breves podem escapar entre amostras. A lista inclui serviços auxiliares usados pelo mesmo processo durante a partida. Compare com uma captura no lobby para identificar candidatos a servidores de partida. O relatório é separado da configuração de sondas, que atualmente só aceita medições TCP.

### MacBook (macOS)

O comando `npm run ui` funciona normalmente no macOS. Para descoberta passiva, instale o Wireshark com suporte a captura local (ChmodBPF) e liste as interfaces:

```sh
/Applications/Wireshark.app/Contents/MacOS/tshark -D
```

Use o Monitor de Atividade para encontrar o PID do processo local. Execute `npm run discover -- --pid 1234 --interface 3 --seconds 120` com os valores encontrados. No macOS o coletor usa os sockets visíveis ao usuário que executa o comando. Se o jogo roda em um Windows remoto, execute a descoberta nele. Em uma VM, execute dentro do Windows para atribuir os sockets ao executável do jogo.

## Testar

```sh
npm run check
npm test
```

## Como a seleção funciona

Cada endpoint recebe a pontuação:

```text
score = latência × peso + jitter × peso + perda percentual × peso
```

Quanto menor o resultado, melhor. Os pesos ficam no arquivo de configuração.

Veja [a arquitetura](docs/architecture.md) para os componentes planejados e os limites desta primeira versão.

## Observação importante

Um produto semelhante ao ExitLag exige relays em diferentes redes/regiões. Alterar apenas a rota local não cria um caminho melhor na internet; o agente precisa comparar a rota direta com caminhos através de infraestrutura própria.
