<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**Orquestre todos os seus agentes. Em um só lugar.**

Rode Claude Code, Codex, Antigravity CLI e mais 30 ao mesmo tempo, e deixe que eles orquestrem uns aos outros.

Gratuito e de código aberto · Windows, macOS e Linux · Sem telemetria

**[Baixar para Windows, macOS e Linux](https://orchbee.com)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[Recursos](#recursos) · [Privacidade](#privacidade) · [Instalação](#instalação) · [Tecnologias](#tecnologias) · [Comunidade](#comunidade)

<a href="https://orchbee.com"><img src="resources/readme/hero.webp" alt="O app Orchbee em três cenas: o Claude Code põe o Antigravity CLI e o Codex para trabalhar; uma marca amarela mostra qual dos cinco agentes precisa de uma resposta; um clique em uma parte de uma página da web diz ao Claude Code o que mudar" width="838" /></a>

</div>

---

O Orchbee é um só espaço onde pessoas e agentes de IA trabalham lado a lado. Cada agente roda sem modificações no próprio terminal, construído sobre o núcleo do [Ghostty](https://ghostty.org).

**A base de tudo é a multiplexação.** Uma sessão de terminal convencional termina quando a janela é fechada. Uma sessão do Orchbee persiste em segundo plano e aceita vários clientes conectados ao mesmo tempo: a interface de terminal, o app para desktop e a linha de comando mostram e controlam a mesma sessão em tempo real.

**Isso faz do Orchbee um ambiente compartilhado por pessoas e agentes.** Toda operação disponível para uma pessoa também está disponível para um agente pela linha de comando `orchbee`. Agentes de CLI como Claude Code, Codex, Antigravity CLI, OpenCode e Pi rodam sem modificações e ganham uma capacidade que não têm sozinhos: **a de trabalhar em conjunto**.

O Orchbee reconhece mais de 30 CLIs de agentes, mostra o status de cada um de relance e organiza o trabalho por projeto na barra lateral.

O nome combina **orch**estrator (orquestrador) com **bee** (abelha): trabalhadores independentes que se coordenam como um só.

> [!NOTE]
> O Orchbee não substitui os seus agentes. Ele dá a eles um terminal onde rodam lado a lado e trabalham em conjunto, e assim você passa de **human-in-the-loop** para **human-on-the-loop**: supervisiona e só intervém quando necessário. Você continua com os agentes que já usa, com as suas próprias contas e configurações.

## Recursos

### Roda os agentes que você já usa

Mesma instalação, mesmo login, mesmas configurações. São mais de 30 agentes no total.

<img src="resources/readme/agents.webp" alt="Os logotipos de quinze agentes: Claude Code, Codex, Antigravity CLI, Grok, Oh My Pi, Pi, OpenCode, GitHub Copilot, Cursor, Cline, Amp, Kilo Code, Kimi, Qwen Code e Kiro CLI" width="838" />

### Em dez terminais, você tem que procurar. No Orchbee, você vê na hora.

Um dos seus agentes está esperando uma resposta. Na barra lateral, é o amarelo.

<img src="resources/readme/compare.webp" alt="À esquerda, janelas de terminal empilhadas, com a que faz uma pergunta embaixo das outras; à direita, os mesmos agentes na barra lateral do Orchbee, com o que faz a pergunta marcado em amarelo" width="838" />

### Transforme o terminal em conversa

Leia as respostas do seu agente, veja os arquivos que ele alterou e aprove os comandos dele. O terminal está sempre a um clique.

Por enquanto, isso funciona só com o Antigravity CLI. Quer o mesmo em outro agente? [Conte para a gente no GitHub](https://github.com/i-need-token/orchbee/issues/21).

<img src="resources/readme/conversation.webp" alt="O app Orchbee: o Antigravity CLI como conversa, com a resposta dele, os arquivos que alterou, cada alteração linha por linha e um comando que espera aprovação" width="838" />

### Um prompt, 48 subagentes trabalhando

Seu agente divide um trabalho grande e inicia os subagentes sozinho. Cada um tem o próprio terminal, e você pode acompanhar ou intervir quando quiser.

<img src="resources/readme/crew.webp" alt="Um agente no app Orchbee que distribuiu 48 módulos, com o estado de cada subagente abaixo dele na lista" width="838" />

### Feche a janela. Continue em qualquer lugar.

Os agentes rodam em segundo plano no seu computador, não na janela. Abra-os de novo no app ou em qualquer terminal.

<img src="resources/readme/back.webp" alt="Os mesmos agentes no app Orchbee e em um terminal" width="838" />

### Todo o resto, na mesma janela

Branches, revisões, servidores e seus outros computadores, sem trocar de app.

<img src="resources/readme/worktrees.webp" alt="O formulário de uma nova árvore de trabalho no app Orchbee, sobre a lista de espaços de trabalho, cada um em seu próprio branch" align="right" width="520" />

#### Um branch para cada tarefa

Abra uma árvore de trabalho do Git na barra lateral, e um agente nunca mexe nos arquivos do outro. Depois de mesclada, remova-a junto com o branch.

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Dois terminais do app Orchbee: o Codex iniciou o Claude Code e o Antigravity CLI com um comando para cada um, e o Claude Code trabalha na parte dele" align="left" width="520" />

#### Agentes podem comandar agentes

Com um comando, um agente inicia outro, passa trabalho para ele e lê a resposta.

<br clear="both" />

<img src="resources/readme/search.webp" alt="A pesquisa no app Orchbee: uma palavra digitada e os agentes, o espaço de trabalho e os arquivos que correspondem a ela" align="right" width="520" />

#### Encontre qualquer coisa

Agentes, espaços de trabalho, arquivos e configurações. Os agentes que esperam por você aparecem primeiro.

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="O app Orchbee enquanto a aba de um arquivo é arrastada: a metade de baixo da página da web ao lado do agente aparece marcada como o novo lugar dela" align="left" width="520" />

#### Coloque o que quiser lado a lado

Agentes, arquivos, páginas da web e terminais: tudo é aba. Arraste uma até a borda para dividir a janela ou deixe-a flutuando por cima.

<br clear="both" />

<img src="resources/readme/review.webp" alt="As alterações de um arquivo, linha por linha, ao lado da lista de todos os arquivos alterados no app Orchbee" align="right" width="520" />

#### Confira cada alteração antes de publicar

Veja o que um agente alterou, arquivo por arquivo, e faça o commit ali mesmo.

<br clear="both" />

<img src="resources/readme/ports.webp" alt="Os servidores que rodam em cada espaço de trabalho no app Orchbee, com as portas e o botão que para um deles" align="left" width="520" />

#### Saiba o que está rodando e onde

Todos os servidores que seus agentes iniciaram, por espaço de trabalho. Pare aquele que você esqueceu.

<br clear="both" />

<img src="resources/readme/machines.webp" alt="O menu de um espaço de trabalho no app Orchbee: três computadores para escolher, com a CPU, a memória e o disco que cada um tem livres" align="right" width="520" />

#### Use também seus outros computadores

Adicione qualquer máquina que você acessa por SSH. Os agentes dela aparecem na mesma lista.

<br clear="both" />

<img src="resources/readme/graph.webp" alt="Os commits de todos os branches em um só gráfico no app Orchbee, e o menu de um dos branches" align="left" width="520" />

#### Veja todos os branches

Compare e mescle os branches dos seus agentes, ou faça rebase deles, direto no gráfico.

<br clear="both" />

### Deixe com a sua cara

Dez temas claros, dez escuros e a cor do tema que você quiser. Use um de dia e outro à noite.

<img src="resources/readme/themes.webp" alt="O app Orchbee em vários temas de cores claros" width="838" />

## Privacidade

O terminal Orchbee não usa telemetria e nunca vai usar. Não enviamos dados de uso para análise, não rastreamos o comportamento dos usuários e não enviamos relatórios de falhas automaticamente. Telemetria anônima ou opcional também é proibida.

## Instalação

> [!IMPORTANT]
> O Orchbee roda no Windows (x86_64), no macOS 13 ou posterior (Apple Silicon e Intel) e no Linux (x86_64 e ARM64).

### Windows: app para desktop, terminal e CLI

Baixe `Orchbee-<version>-windows-x86_64-setup.exe` na [página de versões](https://github.com/i-need-token/orchbee/releases) e execute-o.

- Instala apenas para o usuário atual, sem precisar de direitos de administrador.
- Adiciona o comando `orchbee` ao seu `Path`. Abra um novo terminal para usá-lo.
- O instalador ainda não tem assinatura de código, então o Windows SmartScreen pode pedir que você confirme.

Ou instale somente a interface de terminal e a CLI pelo PowerShell:

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS: app para desktop, terminal e CLI

Na [página de versões](https://github.com/i-need-token/orchbee/releases), baixe a imagem de disco para o chip do seu Mac: `Orchbee-<version>-macos-aarch64.dmg` para Apple Silicon, `Orchbee-<version>-macos-x86_64.dmg` para Intel. Abra-a e arraste o **Orchbee** para Aplicativos. Na primeira vez que é aberto, o app instala o comando `orchbee`, assim como a instalação pelo terminal descrita abaixo.

Ou instale somente a interface de terminal e a CLI por um terminal; o script detecta automaticamente se o Mac é Apple Silicon ou Intel:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- Um link para o comando é criado em `~/.local/bin/orchbee`, e o instalador inclui essa pasta no `PATH` dos novos terminais: duas linhas em `~/.zshenv` no zsh, ou no arquivo de login do bash. Abra um novo terminal para usar o `orchbee`; `orchbee uninstall` remove essas linhas. Em outros shells, o instalador mostra a linha a adicionar.

Limitações conhecidas no macOS:

- Macs com Intel são testados somente em CI.
- As imagens aparecem em terminais compatíveis com o protocolo gráfico Kitty, como Ghostty e kitty; o iTerm2 e o Terminal do macOS mostram uma versão mais grosseira, desenhada com caracteres.

### Linux: app para desktop, terminal e CLI

Na [página de versões](https://github.com/i-need-token/orchbee/releases), baixe o AppImage ou o pacote Debian para o seu processador: `Orchbee-<version>-linux-x86_64.AppImage` ou `Orchbee-<version>-linux-x86_64.deb`; para ARM64, os arquivos com `linux-aarch64` no nome. Torne o AppImage executável e abra-o, ou instale o pacote no Debian ou no Ubuntu com `sudo apt install ./Orchbee-<version>-linux-x86_64.deb`. Na primeira vez que é aberto, o app instala o comando `orchbee`, assim como a instalação pelo terminal descrita abaixo.

Ou instale somente a interface de terminal e a CLI por um terminal; o script detecta automaticamente se é x86_64 ou ARM64:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- Tudo fica na sua pasta pessoal; não é preciso ter acesso root.
- Um link para o comando é criado em `~/.local/bin/orchbee`, e o instalador inclui essa pasta no `PATH` dos novos terminais: duas linhas em `~/.bashrc` no bash, ou em `~/.zshenv` no zsh. Abra um novo terminal para usar o `orchbee`; `orchbee uninstall` remove essas linhas. Em outros shells, o instalador mostra a linha a adicionar.

Limitações conhecidas no Linux:

- ARM64 é testado somente em CI.
- O GNOME só mostra o ícone do Orchbee no painel com a extensão AppIndicator, que o Ubuntu já inclui.
- As senhas de máquinas remotas ficam guardadas em um chaveiro do Secret Service, como o GNOME Keyring ou o KWallet; sem um chaveiro, como em um servidor, o Orchbee pede a senha toda vez.

### Somente terminal e CLI

```sh
npm install -g orchbee@next
```

Requer Node.js 22 ou posterior. Instala a interface de terminal e a CLI, sem o app para desktop.

### Iniciar

```sh
orchbee          # abre a interface de terminal
```

Ou abra o **Orchbee** pelo menu Iniciar no Windows, pela pasta Aplicativos no macOS ou pelo menu de aplicativos no Linux.

### Atualizar

```sh
orchbee update
```

Instala a versão mais recente ao lado da que você já tem. Os terminais e agentes em execução continuam rodando; abra o Orchbee de novo para usar a nova versão. O app para desktop também oferece **Atualizar** quando há uma versão mais nova pronta. A versão 0.1.0-beta.1 não tem o comando de atualização; a partir dela, instale a próxima versão manualmente uma única vez, com o instalador ou o npm, como descrito acima.

### Desinstalar

No Windows, remova o Orchbee em **Configurações › Aplicativos** ou execute `orchbee uninstall`. No macOS, execute `orchbee uninstall` e depois mova o **Orchbee** da pasta Aplicativos para o Lixo. No Linux, execute `orchbee uninstall` e depois exclua o AppImage ou, no caso do pacote Debian, execute `sudo apt remove orchbee`. Se a instalação foi feita pelo npm, execute `orchbee uninstall` e depois `npm rm -g orchbee`. Seus dados em `~/.orchbee` são mantidos; adicione `--delete-data` para removê-los também.

<details>
<summary>Compilar a partir do código-fonte</summary>

**Pré-requisitos:** Windows 11, Git, Node.js >=22, Corepack, Rust 1.97.0 via rustup, Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

Inicie o app para desktop:

```bash
pnpm desktop
```

Compile a interface de terminal em uma pasta e depois execute o programa que o comando indicar:

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## Tecnologias

- **Rust** — interface de terminal, linha de comando e serviços em segundo plano
- **Zig** — processo de terminal nativo
- **Ghostty VT** — emulação de terminal
- **Electron** — base do app para desktop
- **React** — interface do app para desktop
- **TypeScript** — código do app para desktop e dos pacotes compartilhados
- **WebGPU** — renderização do terminal acelerada por GPU
- **Node.js** — ferramentas do repositório

## Comunidade

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) — relatos de bugs e pedidos de recursos
- [Política de Segurança](SECURITY.md) — comunicação privada de vulnerabilidades

## Histórico de estrelas

<a href="https://www.star-history.com/?repos=i-need-token%2Forchbee&type=date&logscale=&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
   <img alt="Gráfico do histórico de estrelas" src="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
 </picture>
</a>

## Licença

[MIT](LICENSE). Os componentes de terceiros estão listados em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
