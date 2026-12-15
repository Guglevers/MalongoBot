# MalongoBot: especificação

App desktop (Windows) para canais de long play no YouTube. Os amigos que gravam juntos entram numa sala, compartilham um timer de episódio e, quando o tempo acaba, todos ouvem o mesmo som e veem a logo do canal aparecer por cima do jogo. Qualquer canal pode baixar e trocar sons e logo pelos seus.

Decisões tomadas na entrevista de 15/12/2026. A segunda rodada, que fechou a etapa inicial, está em [Fechamento da etapa inicial](#fechamento-da-etapa-inicial).

## Escopo

### Salas e conexão
- Conexão **peer-to-peer via WebRTC**, sem servidor próprio. O "aperto de mão" usa relays públicos do Nostr através da lib [Trystero](https://github.com/dmotz/trystero); depois disso os dados vão direto entre os PCs.
- Entrar numa sala é por **código de convite** (ex: `K7QF-9XMB-2HTD`). O código também é a senha que criptografa a sinalização.
- A tela inicial lista as **salas recentes** (criadas ou visitadas) para reentrar com um clique.
- Não existe dono: a sala existe enquanto houver alguém dentro.
- Redes restritas (empresa, faculdade, alguns 4G, CGNAT forte), onde a conexão direta falha: o app detecta a falha, avisa na sala e leva às configurações de um servidor TURN que a pessoa cria num serviço gratuito. Veja [Fechamento da etapa inicial](#fechamento-da-etapa-inicial).

### Timer
- **Qualquer participante** pode iniciar, pausar, retomar, zerar e mudar a duração. A sala mostra quem fez a última ação.
- Duração padrão de 20 min, com atalhos (10/15/20/25/30) e valor personalizado.
- Contador de episódios.
- Quando chega a zero: toca o som, aparece o alerta, e o timer **fica parado em 00:00** até alguém clicar em "Próximo episódio".
- Sincronização: o fim do episódio é guardado em **tempo da sala** (o relógio local mais a mediana das diferenças para os relógios dos outros participantes, medidas o tempo todo). Assim o episódio acaba no mesmo instante em todos os PCs, mesmo com os relógios do Windows diferentes.

### Sons
- Cada pessoa tem a própria **biblioteca de sons** (MP3, WAV, OGG, WebM...), que entra **arrastando o arquivo**, pelo explorador de arquivos ou **gravando pelo microfone** no app.
- Cada pessoa marca quais sons dela vão para a **pool da sala** (com "selecionar todos"). A marcação fica salva e vale para qualquer sala.
- A pool da sala junta os sons marcados de todos os participantes conectados.
- Modos:
  - **Embaralhar** (padrão): cada som toca uma vez antes de algum repetir.
  - **Em ordem**: a fila da sala pode ser reordenada por qualquer participante.
- O próximo som é sorteado **quando o episódio começa**, e o arquivo é enviado para todos antes do fim. A sala mostra "Próximo: *som* (de Fulano)", com botão para sortear outro ou pular.
- Sem sons na pool, toca um som padrão do app.
- Volume é configuração local de cada pessoa.

### Alerta (logo)
- Quando o timer acaba, uma janela transparente aparece **por cima do jogo, no canto inferior esquerdo** do monitor onde está o jogo, com a logo animada e um balão "O vídeo acabou!". Some sozinha depois de alguns segundos.
- Não rouba o foco do jogo e não recebe cliques. Funciona com jogos em janela ou tela cheia sem bordas; em tela cheia exclusiva o Windows não deixa nada aparecer por cima.
- A **logo é da sala**: quem trocar, troca para todos (o arquivo é enviado pelo P2P).
- Aceita **PNG/JPG** (o app anima: entra, balança, sai) ou **GIF animado** (toca o GIF).
- Logo padrão: o gato Malongo.

### Extras da primeira versão
- **Registro da sessão**: horário de início, pausas e fim de cada episódio, exportável em texto/CSV para ajudar na edição.
- **Fonte para o OBS**: links de "Browser Source" (servidos em `localhost`) que mostram o timer e/ou o alerta na gravação ou na live.

### Geral
- Só Windows.
- App em **português e inglês** (detecta o idioma do sistema, com seletor). README em PT e EN.
- Apelido pedido na primeira vez que abre o app.
- Distribuição pelo **GitHub Releases**: GitHub Actions compila quando uma tag `v*` é criada e publica instalador + `.exe` portátil. O app avisa quando sai versão nova.

### Fora do escopo (por enquanto)
- Atalhos globais de teclado.
- Aviso antes do fim ("faltam 2 min").
- Cortar trecho do áudio.
- macOS e Linux.
- Atualização automática (só aviso).

## Arquitetura

```
┌───────────────────────────── PC de cada participante ─────────────────────────────┐
│  Frontend (React, WebView2)                     Backend (Go)                       │
│  ─ telas e estado da sala                       ─ arquivos: %APPDATA%\MalongoBot  │
│  ─ P2P: Trystero (WebRTC + Nostr)  ◄─ Wails ─►  ─ alarme do fim do timer          │
│  ─ toca o som (Web Audio)                       ─ janela de alerta (Win32 nativo) │
│  ─ grava microfone (MediaRecorder)              ─ servidor OBS em localhost       │
└────────────────────────────────────────────────────────────────────────────────────┘
          ▲  WebRTC direto (estado da sala, arquivos de som e logo)  ▲
          └──────────────────────── outros participantes ────────────┘
```

- **Estado da sala** replicado entre todos: `timer`, `pool` (modo, fila, sacola do embaralhamento), `logo` e `meta` (nome). Cada seção tem uma versão (relógio lógico híbrido + id do peer); a maior versão vence, então ações simultâneas convergem para o mesmo resultado em todos os PCs.
- **Presença** de cada peer: apelido e lista dos sons que ele colocou na pool.
- **Arquivos** (sons e logos) são identificados pelo hash SHA-256 do conteúdo. Quem não tem um arquivo pede para quem tem, e guarda em cache.
- O **alarme** do fim do timer é agendado no Go, para disparar na hora mesmo com o app minimizado.
- A **janela de alerta** é uma janela Win32 em camadas (`WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOPMOST`), desenhada em Go. Não usa uma segunda WebView.

### Arquivos locais (`%APPDATA%\MalongoBot`)
| Caminho | Conteúdo |
| --- | --- |
| `settings.json` | apelido, idioma, volume, duração do alerta, salas recentes, TURN, porta do OBS, busca por atualização |
| `library.json` | índice dos sons e logos da pessoa (nome, hash, se está na pool) |
| `media/<hash>` | arquivos de som e logo (próprios e recebidos de outros) |
| `sessions/` | registros de sessão |

## Fases
1. **Núcleo**: biblioteca de sons e logos, sala P2P com timer sincronizado, pool de sons, alerta sobre o jogo, i18n. (feito)
2. Registro da sessão, fonte para o OBS. (feito)
3. README PT/EN, GitHub Actions de release, aviso de versão nova. (feito)
4. Fechamento da etapa inicial: licença, redes restritas, privacidade, checksums, preparação da assinatura, primeiro release beta. (feito, falta publicar)

## Fechamento da etapa inicial

Decisões da segunda rodada da entrevista, em 15/12/2026.

| Ponto | Decisão |
| --- | --- |
| Licença | **MIT**. |
| Aviso do SmartScreen | **Sem assinatura por enquanto**, como fazem os apps pequenos open source. Cada release publica um `SHA256SUMS.txt` e o README ensina a passar pelo aviso e a conferir o download. O pedido de certificado gratuito ao **SignPath Foundation** é feito depois do primeiro release (requisito deles). O workflow já tem o passo de assinatura, que liga sozinho quando o repositório for configurado. Passos em [SIGNING.md](SIGNING.md). |
| Redes restritas | **Detectar e orientar**, sem TURN embutido. Quando o Trystero acha alguém pela sinalização mas a conexão WebRTC falha, a sala mostra um aviso que leva à seção de TURN das Configurações. Lá dá para colar vários endereços, testar o servidor (o app pede um endereço de relay e diferencia usuário/senha recusados de servidor inacessível) e reconectar na sala. O README tem um passo a passo com serviços gratuitos (ExpressTURN, Metered Open Relay). Depois de pronto, ficou decidido que TURN **não é prioridade**: quem grava em casa quase nunca precisa, então o que existe fica como está e o assunto só volta se aparecerem casos reais. |
| Tela cheia exclusiva | **Aceitar e documentar.** O alerta não aparece por cima de jogos em tela cheia exclusiva; o som e o OBS funcionam. O README orienta a usar janela sem bordas. Overlay injetado no jogo foi descartado (complexidade e risco com anti-cheat). |
| Porta do OBS ocupada | O app tenta as 10 portas seguintes e mostra os links certos nas Configurações. |
| Privacidade | Seção no README listando cada conexão do app (relays Nostr, participantes, TURN, GitHub). A busca por atualização pode ser desligada nas Configurações. |
| Publicação | Trabalho em uma branch com pull request (o CI roda antes de entrar na `master`). Primeiro release como **beta** (`v0.1.0-beta.1`, publicado como pre-release, que o aviso de atualização ignora); depois dos testes numa gravação real sai a `v0.1.0`. |
