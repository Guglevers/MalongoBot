<p align="center">
  <img src="build/appicon.png" width="128" alt="Gato Malongo">
</p>

<h1 align="center">MalongoBot</h1>

<p align="center">
  O timer de episódios para quem grava long plays com os amigos.<br>
  <a href="README.en.md">English</a>
</p>

---

Vocês gravam 6 horas de jogatina e querem tirar vários vídeos de 20 minutos dela. O MalongoBot deixa todo mundo no **mesmo timer**: quando o episódio acaba, **todos ouvem o mesmo som** e a **logo do canal aparece no canto da tela**, por cima do jogo. Aí é só fechar a cena e começar o próximo episódio.

Funciona **sem servidor**: os PCs se conectam direto entre si (peer-to-peer). E dá pra deixar com a cara do seu canal, com seus próprios áudios e sua logo.

## Recursos

- **Salas com código de convite.** Crie uma sala, mande o código (`K7QF-9XMB-2HTD`) pros amigos no Discord e pronto.
- **Timer sincronizado.** Qualquer participante inicia, pausa ou reinicia, e todo mundo vê na hora quem fez o quê. O fim do episódio bate no mesmo instante em todos os PCs, mesmo que os relógios do Windows estejam diferentes.
- **Sons personalizados.** Arraste arquivos de áudio pro app ou grave pelo microfone. Cada um marca quais sons entram na **pool da sala**:
  - **Embaralhar:** cada som toca uma vez antes de algum repetir.
  - **Em ordem:** vocês definem a sequência.
- **Alerta por cima do jogo.** A logo aparece animada no canto inferior esquerdo, com um balão "O vídeo acabou!". Não rouba o foco do jogo e some sozinha.
- **Logo do canal.** PNG, JPG ou WebP ganham a animação do app, e GIF animado toca do jeito que é. Quem troca a logo, troca pra sala toda.
- **Registro da sessão.** Horário de início, pausas e fim de cada episódio, exportável em TXT ou CSV pra ajudar na edição.
- **Fonte pro OBS.** Links de "Navegador" (Browser Source) pra mostrar o timer e o alerta na gravação ou na live.
- Em **português e inglês**.

## Download

1. Vá em [**Releases**](https://github.com/Guglevers/MalongoBot/releases). As versões marcadas como **Pre-release** são betas de teste.
2. Baixe uma das opções:
   - `MalongoBot-x.y.z-setup.exe`: instalador, cria atalho no menu Iniciar.
   - `MalongoBot-x.y.z-portable.exe`: é só abrir, sem instalar.
3. O app ainda não tem assinatura digital, então o Windows pode mostrar **"O Windows protegeu o computador"**. Clique em **Mais informações → Executar assim mesmo**.

Precisa de Windows 10 ou 11. O WebView2, que vem no Windows, é usado pra desenhar a interface.

O app avisa quando sai uma versão nova (dá pra desligar em **Configurações**).

**Conferir o download (opcional):** cada release traz um `SHA256SUMS.txt` com a impressão digital de cada arquivo. No PowerShell, rode `Get-FileHash .\MalongoBot-x.y.z-setup.exe` e compare o resultado com a linha do arquivo. Se bater, o arquivo é exatamente o que o GitHub Actions compilou a partir deste código.

## Como usar

1. **Primeira vez:** escolha o apelido que os outros vão ver.
2. **Criar sala:** dê um nome e escolha a duração do episódio (20 min é o padrão). O código da sala aparece no topo: clique pra copiar e mande pros amigos.
3. **Entrar numa sala:** cole o código na tela inicial e clique em **Entrar**. As salas que você já usou ficam na lista pra reentrar com um clique.
4. **Timer:** clique em **Iniciar episódio**. Quando acabar, toca o som, a logo aparece e o timer fica em 00:00 esperando alguém clicar em **Próximo episódio**.
5. **Sons:** em **Adicionar sons** (ou no ícone de nota dentro da sala), arraste arquivos MP3, WAV, OGG, M4A ou WebM (até 10 MB), ou grave pelo microfone (até 30 s). Os sons marcados entram na pool das salas. Na aba **Sons** da sala dá pra escolher entre embaralhar ou tocar em ordem, ver qual vai ser o próximo e sortear outro.
6. **Logo:** na aba **Logo**, adicione a imagem do seu canal e clique nela pra usar na sala. **Testar alerta** mostra como vai ficar.
7. **Registro:** a aba **Registro** lista os episódios da sessão. Exporte em TXT ou CSV no fim da gravação.

O app pode ficar minimizado durante o jogo: o alerta e o som chegam mesmo assim.

### Usando com o OBS

Em **Configurações → Fonte pro OBS** estão os links. No OBS, adicione uma fonte **Navegador** com:

| Link | Mostra |
| --- | --- |
| `http://localhost:7417/obs/timer` | o timer, com fundo transparente |
| `http://localhost:7417/obs/alert` | o alerta da logo no canto inferior esquerdo (use o tamanho da cena, ex. 1920×1080) |
| `http://localhost:7417/obs/alert?sound=1` | o alerta com o som (marque "Controlar áudio pelo OBS") |

Opções extras no fim do link: no timer, `&size=120` (tamanho da fonte em px), `&color=ffffff` e `&label=0` (esconde o "Episódio N"). No alerta, `&scale=1.5`, `&seconds=8` e `&test=1` (repete um alerta de teste a cada 8 s, pra posicionar).

Se a porta 7417 estiver ocupada (por exemplo, com duas instâncias do app abertas), o app usa a próxima livre e mostra os links certos em **Configurações**.

## Privacidade e conexões

O MalongoBot não tem servidor próprio, conta, anúncio nem telemetria. Ele só se conecta com:

| Com quem | Quando | O que vai |
| --- | --- | --- |
| **Relays públicos do Nostr** | Ao entrar numa sala | Só o "aperto de mão" pros PCs se acharem, criptografado com o código da sala. Seu apelido e seus arquivos não passam por eles. |
| **Os outros participantes** | Enquanto você está na sala | Direto entre os PCs, por WebRTC criptografado: seu apelido, os nomes dos sons que você pôs na pool, o estado do timer e, quando preciso, os arquivos de som e a logo da sala. Como em qualquer conexão P2P, os participantes ficam sabendo o seu endereço IP. |
| **Seu servidor TURN** | Só se você configurar um | Repassa a conexão com os outros participantes, ainda criptografada. |
| **GitHub** (`api.github.com`) | Ao abrir o app | Pergunta qual é a versão mais nova. Dá pra desligar em **Configurações**. |

- O código da sala também é a senha que criptografa o aperto de mão. Quem não tem o código não acha a sala.
- Como qualquer serviço na internet, os relays, o servidor TURN e o GitHub veem o endereço IP de quem se conecta a eles.
- As fontes do OBS rodam só no seu PC (`localhost`) e não aceitam conexões de fora.
- Seus arquivos ficam em `%APPDATA%\MalongoBot`.

## Redes restritas (TURN)

Na maioria das casas a conexão direta funciona. Algumas redes bloqueiam: de empresa, de faculdade, alguns 4G/5G e provedores com CGNAT. Quando isso acontece, aparece na sala o aviso **"Não deu para conectar com alguém da sala"**. A solução é um servidor **TURN**, que repassa a conexão. Existem serviços com plano gratuito que bastam pro MalongoBot, que troca pouquíssimos dados (só os arquivos de som e logo pesam alguma coisa).

1. Crie uma conta gratuita num serviço de TURN. Duas opções:
   - [**ExpressTURN**](https://www.expressturn.com/): plano grátis com 1000 GB por mês, porta 3478 (UDP e TCP).
   - [**Metered Open Relay**](https://www.metered.ca/tools/openrelay/): plano grátis com 20 GB por mês, portas 80 e 443 (incluindo `turns:`, que passa pela maioria dos firewalls).
2. No painel do serviço, copie o **endereço** do servidor (começa com `turn:` ou `turns:`), o **usuário** e a **senha**.
3. No MalongoBot, abra **Configurações → Servidor TURN** e cole os três. Se o serviço der vários endereços, cole todos no mesmo campo, separados por espaço.
4. Clique em **Testar**. Se aparecer "Funcionou", está certo. Se não, o app diz se o problema é o usuário e a senha ou o endereço.
5. Se você já estiver numa sala, clique em **Reconectar agora**.

Quem configura o TURN passa a conseguir se conectar com todo mundo da sala. Se mais de uma pessoa estiver numa rede restrita, todas elas precisam configurar (podem usar a mesma conta). Em rede de empresa ou faculdade que bloqueia quase tudo, prefira um endereço `turns:` na porta 443.

## Problemas comuns

**A conexão com um amigo não acontece.** Veja [Redes restritas (TURN)](#redes-restritas-turn).

**A logo não aparece por cima do jogo.** Jogos em **tela cheia exclusiva** não deixam nenhuma janela aparecer por cima. Use o modo **janela sem bordas** (borderless / tela cheia em janela), que a maioria dos jogos atuais tem. O som e as fontes do OBS funcionam em qualquer modo. O alerta aparece no monitor onde está a janela em foco.

**Não ouço o som.** Confira o volume em **Configurações** e use **Testar som**.

## Desenvolvimento

Feito com [Wails v2](https://wails.io) (Go) e React + TypeScript + Vite, com Tailwind e shadcn/ui. O P2P usa [Trystero](https://github.com/dmotz/trystero).

Requisitos: Go 1.25+, Node 22+ e o Wails CLI (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.13.0`).

```sh
wails dev     # desenvolvimento com hot reload
wails build   # gera build/bin/malongoBot.exe
```

Pra testar uma sala sozinho, rode duas instâncias com perfis separados (cada perfil tem a própria pasta de dados):

```powershell
$env:MALONGOBOT_PROFILE="a"; .\build\bin\malongoBot.exe
$env:MALONGOBOT_PROFILE="b"; .\build\bin\malongoBot.exe   # em outro terminal
```

A especificação completa está em [docs/SPEC.md](docs/SPEC.md).

**Publicar uma versão:** crie e envie uma tag `vX.Y.Z` (`git tag v0.2.0 && git push origin v0.2.0`). O GitHub Actions compila e publica o instalador, o executável portátil e o `SHA256SUMS.txt` no Releases. Tags com sufixo (`v0.2.0-beta.1`) saem como **Pre-release** e não disparam o aviso de atualização no app. A assinatura de código está descrita em [docs/SIGNING.md](docs/SIGNING.md).

## Licença

[MIT](LICENSE): pode usar, modificar e distribuir à vontade, mantendo o aviso de copyright.
