# Assinatura de código (SignPath)

O MalongoBot ainda **não é assinado**. Por isso o Windows mostra o aviso do SmartScreen ("O Windows protegeu o computador") quando alguém abre um download novo. O plano é pedir o certificado gratuito que a [SignPath Foundation](https://signpath.org) oferece a projetos open source. O workflow de release já tem o passo de assinatura pronto, desligado até o repositório ser configurado (seção 3).

Enquanto isso, cada release publica um `SHA256SUMS.txt` e o README explica o aviso e como conferir o download.

## 1. Antes de pedir

Condições da SignPath Foundation ([termos](https://signpath.org/terms)) e a situação do projeto:

| Condição | Situação |
| --- | --- |
| Licença aprovada pela OSI, sem licenciamento duplo comercial | OK: MIT ([LICENSE](../LICENSE)). |
| Nenhum componente proprietário | OK: todas as dependências são open source. A logo padrão (gato Malongo) foi feita para o projeto. |
| Projeto mantido ativamente | OK. |
| **Já lançado** na forma que vai ser assinada | **Falta:** publicar o primeiro release (`v0.1.0-beta.1`) antes de pedir. |
| Funcionalidade descrita na página de download | OK: README e notas de cada release. |
| Assinar só os próprios projetos e binários | OK: o repositório é seu e o exe é compilado pelo GitHub Actions, em runner do próprio GitHub. |
| Sem ferramentas de invasão | OK. |
| Privacidade: dizer o que o app envia e para quem, com opção de desligar o que não foi pedido pelo usuário | OK: seção "Privacidade e conexões" do README. A busca por atualização (a única conexão fora de uma sala) pode ser desligada nas Configurações. |
| Desinstalação, se houver instalador | OK: o instalador registra o desinstalador em "Adicionar ou remover programas". |
| **Verificação em duas etapas (MFA)** para todos do time, no GitHub e no SignPath | **Falta:** ative no GitHub em *Settings → Password and authentication*, e no SignPath quando criar a conta. |
| Papéis de assinatura (autores, revisores, aprovadores) | Você nos três papéis. Pull requests de outras pessoas precisam da sua revisão antes do merge, e cada release precisa da sua aprovação no SignPath. |
| Build verificável a partir do código | OK: o GitHub Actions compila a partir da tag. |

## 2. Fazer o pedido

1. Publique o primeiro release (a tag `v0.1.0-beta.1`).
2. Ative a verificação em duas etapas no GitHub.
3. Preencha o formulário em <https://signpath.org/apply>.

A aprovação é manual e fica a critério deles, e pode levar algumas semanas. Nada no app depende disso.

## 3. Quando aprovarem

### No SignPath (signpath.io)

1. Crie (ou confirme) o projeto com o slug **`MalongoBot`**.
2. Crie a política de assinatura **`release-signing`**, com aprovação manual.
3. Conecte o repositório como *trusted build system* do GitHub.com. Se pedirem, instale o app do SignPath no GitHub.
4. Configure o artefato. O workflow envia um ZIP com os dois arquivos na raiz:
   - `MalongoBot-<versão>-portable.exe`
   - `MalongoBot-<versão>-setup.exe`

   Os dois devem ser assinados com Authenticode, e o nome do produto deve ficar restrito a `MalongoBot`. Os detalhes estão na documentação de [artifact configuration](https://docs.signpath.io/artifact-configuration).
5. Crie um usuário de CI com permissão de *submitter* nessa política e gere um token de API para ele.

Se escolher outros slugs, crie também as variáveis `SIGNPATH_PROJECT_SLUG` e `SIGNPATH_POLICY_SLUG` (passo seguinte).

### No GitHub (*Settings → Secrets and variables → Actions*)

| Tipo | Nome | Valor |
| --- | --- | --- |
| Secret | `SIGNPATH_API_TOKEN` | o token do usuário de CI |
| Variable | `SIGNPATH_ORGANIZATION_ID` | o id da organização no SignPath |

Com a variável `SIGNPATH_ORGANIZATION_ID` criada, o passo de assinatura do [release.yml](../.github/workflows/release.yml) liga sozinho. A cada tag, o workflow envia os arquivos ao SignPath e **espera até 1 hora** você aprovar o pedido no site. Só depois publica o release, já com os arquivos assinados e o `SHA256SUMS.txt` calculado sobre eles.

### No README

A SignPath exige uma seção com o termo **"Code signing policy"** na página inicial do projeto. Cole esta seção no fim do `README.md` e do `README.en.md`:

```md
## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- Committers and reviewers: [Guglevers](https://github.com/Guglevers)
- Approvers: [Guglevers](https://github.com/Guglevers)

Privacy policy: see [Privacy and connections](README.en.md#privacy-and-connections).
```

O termo também precisa aparecer na página de download. Para isso, acrescente em [.github/release-notes.md](../.github/release-notes.md) um link para essa seção.

## Limite conhecido

O exe que o instalador coloca no PC não recebe uma assinatura separada: são assinados o instalador e o exe portátil, que são os arquivos baixados. O SmartScreen avalia o arquivo baixado, então isso basta para o aviso sumir. Assinar também o exe de dentro exigiria compilar o instalador em duas etapas, com dois pedidos de assinatura por release.
