<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**Todos os agentes orquestrados. Um só espaço.**

Claude Code, Codex, Antigravity CLI e mais 30 a correr em simultâneo e a orquestrarem-se uns aos outros.

Gratuito e de código aberto · Windows, macOS e Linux · Sem telemetria

**[Transferir para Windows, macOS e Linux](https://orchbee.com)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[Funcionalidades](#funcionalidades) · [Privacidade](#privacidade) · [Instalação](#instalação) · [Tecnologias](#tecnologias) · [Comunidade](#comunidade)

<a href="https://orchbee.com"><img src="resources/readme/hero.webp" alt="A aplicação Orchbee em três cenas: o Claude Code põe o Antigravity CLI e o Codex a trabalhar; uma marca amarela mostra qual dos cinco agentes precisa de uma resposta; um clique numa parte de uma página Web indica ao Claude Code o que alterar" width="838" /></a>

</div>

---

O Orchbee é um só espaço onde pessoas e agentes de IA trabalham lado a lado. Cada agente é executado sem alterações no seu próprio terminal, criado sobre o núcleo do [Ghostty](https://ghostty.org).

**A base de tudo é a multiplexagem.** Uma sessão de terminal convencional termina quando a janela se fecha. Uma sessão do Orchbee mantém-se em segundo plano e aceita vários clientes ligados em simultâneo: a interface de terminal, a aplicação de ambiente de trabalho e a linha de comandos apresentam e controlam a mesma sessão em tempo real.

**Isto faz do Orchbee um ambiente partilhado por pessoas e agentes.** Todas as operações ao alcance de uma pessoa estão igualmente ao alcance de um agente, através da linha de comandos `orchbee`. Os agentes de CLI, como o Claude Code, o Codex, o Antigravity CLI, o OpenCode e o Pi, funcionam sem alterações e ganham uma capacidade que, sozinhos, não têm: **a de trabalhar em conjunto**.

O Orchbee reconhece mais de 30 CLI de agentes, mostra num relance o estado de cada um e organiza o trabalho por projeto na barra lateral.

O nome junta **orch**estrator («orquestrador») e **bee** («abelha»): trabalhadoras independentes que se coordenam como uma só.

> [!NOTE]
> O Orchbee não substitui os seus agentes. Dá-lhes um terminal onde correm lado a lado e trabalham em conjunto, para que passe de **human-in-the-loop** a **human-on-the-loop**: supervisiona e só intervém quando é necessário. Continua a usar os mesmos agentes, com as suas próprias contas e definições.

## Funcionalidades

### Funciona com os agentes que já usa

A mesma instalação, a mesma conta, as mesmas definições. Mais de 30 agentes ao todo.

<img src="resources/readme/agents.webp" alt="Os logótipos de quinze agentes: Claude Code, Codex, Antigravity CLI, Grok, Oh My Pi, Pi, OpenCode, GitHub Copilot, Cursor, Cline, Amp, Kilo Code, Kimi, Qwen Code e Kiro CLI" width="838" />

### Em dez terminais, é preciso procurar. No Orchbee, vê-se logo.

Um dos seus agentes está à espera de uma resposta. Na barra lateral, é o amarelo.

<img src="resources/readme/compare.webp" alt="À esquerda, janelas de terminal amontoadas, com a que faz uma pergunta por baixo das outras; à direita, os mesmos agentes na barra lateral do Orchbee, com o que faz a pergunta assinalado a amarelo" width="838" />

### Transforme o terminal numa conversa

Leia as respostas do seu agente, veja os ficheiros que alterou e aprove os comandos. O terminal está sempre à distância de um clique.

Por agora, funciona apenas com o Antigravity CLI. Quer o mesmo para outro agente? [Diga-nos no GitHub](https://github.com/i-need-token/orchbee/issues/21).

<img src="resources/readme/conversation.webp" alt="A aplicação Orchbee: o Antigravity CLI em forma de conversa, com a resposta, os ficheiros alterados, cada alteração linha a linha e um comando que aguarda aprovação" width="838" />

### Um pedido, 48 subagentes a trabalhar

O seu agente divide uma tarefa grande e trata ele próprio de iniciar os subagentes. Cada um tem o seu terminal, para acompanhar ou intervir a qualquer momento.

<img src="resources/readme/crew.webp" alt="Um agente na aplicação Orchbee que distribuiu 48 módulos, com o estado de cada subagente por baixo dele na lista" width="838" />

### Feche a janela. Continue em qualquer lado.

Os agentes correm em segundo plano no computador, não na janela. Volte a abri-los na aplicação ou em qualquer terminal.

<img src="resources/readme/back.webp" alt="Os mesmos agentes na aplicação Orchbee e num terminal" width="838" />

### Tudo o resto, na mesma janela

Ramos, revisões, servidores e os seus outros computadores, sem mudar de aplicação.

<img src="resources/readme/worktrees.webp" alt="O formulário de uma nova árvore de trabalho na aplicação Orchbee, sobre a lista de espaços de trabalho, cada um no seu próprio ramo" align="right" width="520" />

#### Um ramo para cada tarefa

Abra uma árvore de trabalho do Git a partir da barra lateral e nenhum agente mexe nos ficheiros de outro. Depois de integrada, remova-a juntamente com o ramo.

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Dois terminais da aplicação Orchbee: o Codex iniciou o Claude Code e o Antigravity CLI com um comando cada, e o Claude Code trabalha na sua parte" align="left" width="520" />

#### Os agentes também comandam agentes

Com um comando, um agente inicia outro, entrega-lhe trabalho e lê a resposta.

<br clear="both" />

<img src="resources/readme/search.webp" alt="A pesquisa na aplicação Orchbee: uma palavra escrita e os agentes, o espaço de trabalho e os ficheiros que lhe correspondem" align="right" width="520" />

#### Encontre tudo o que procura

Agentes, espaços de trabalho, ficheiros e definições. Os agentes que estão à sua espera aparecem primeiro.

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="A aplicação Orchbee enquanto o separador de um ficheiro é arrastado: a metade inferior da página Web ao lado do agente está assinalada como o novo lugar do ficheiro" align="left" width="520" />

#### Ponha o que quiser lado a lado

Agentes, ficheiros, páginas Web e terminais: tudo são separadores. Arraste um até à margem para dividir a janela ou deixe-o a flutuar por cima.

<br clear="both" />

<img src="resources/readme/review.webp" alt="As alterações a um ficheiro, linha a linha, ao lado da lista de todos os ficheiros alterados na aplicação Orchbee" align="right" width="520" />

#### Veja cada alteração antes de a publicar

Percorra o que um agente alterou, ficheiro a ficheiro, e faça o commit ali mesmo.

<br clear="both" />

<img src="resources/readme/ports.webp" alt="Os servidores em execução em cada espaço de trabalho na aplicação Orchbee, com as respetivas portas e o botão para parar um deles" align="left" width="520" />

#### Saiba o que está a correr e onde

Todos os servidores iniciados pelos seus agentes, por espaço de trabalho. Pare aquele que ficou esquecido.

<br clear="both" />

<img src="resources/readme/machines.webp" alt="O menu de um espaço de trabalho na aplicação Orchbee: três computadores à escolha, com a CPU, a memória e o disco que cada um tem livres" align="right" width="520" />

#### Use também os seus outros computadores

Adicione qualquer máquina acessível por SSH. Os agentes dessa máquina aparecem na mesma lista.

<br clear="both" />

<img src="resources/readme/graph.webp" alt="Os commits de todos os ramos num único gráfico na aplicação Orchbee e o menu de um dos ramos" align="left" width="520" />

#### Veja todos os ramos

Compare e integre os ramos dos seus agentes, ou faça rebase, diretamente no gráfico.

<br clear="both" />

### Deixe-o ao seu gosto

Dez temas claros, dez escuros e a cor do tema que quiser. Use um de dia e outro à noite.

<img src="resources/readme/themes.webp" alt="A aplicação Orchbee com vários temas claros" width="838" />

## Privacidade

O terminal Orchbee não utiliza telemetria e nunca o fará. Não enviamos dados de utilização para análise, não seguimos o comportamento dos utilizadores e não enviamos relatórios de falhas automaticamente. A telemetria anónima ou opcional também é proibida.

## Instalação

> [!IMPORTANT]
> O Orchbee funciona em Windows (x86_64), em macOS 13 ou posterior (Apple silicon e Intel) e em Linux (x86_64 e ARM64).

### Windows: aplicação de ambiente de trabalho, terminal e CLI

Transfira `Orchbee-<version>-windows-x86_64-setup.exe` da [página de versões](https://github.com/i-need-token/orchbee/releases) e execute-o.

- Instala apenas para o utilizador atual; não são necessários direitos de administrador.
- Adiciona o comando `orchbee` ao `Path`. Abra um novo terminal para o utilizar.
- O instalador ainda não tem assinatura de código, por isso o Windows SmartScreen pode pedir uma confirmação.

Ou instale apenas a interface de terminal e a CLI a partir do PowerShell:

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS: aplicação de ambiente de trabalho, terminal e CLI

Na [página de versões](https://github.com/i-need-token/orchbee/releases), transfira a imagem de disco que corresponde ao chip do seu Mac: `Orchbee-<version>-macos-aarch64.dmg` para Apple silicon, `Orchbee-<version>-macos-x86_64.dmg` para Intel. Abra-a e arraste o **Orchbee** para Aplicações. No primeiro arranque, a aplicação instala o comando `orchbee`, tal como a instalação pelo terminal descrita abaixo.

Ou instale apenas a interface de terminal e a CLI a partir de um terminal; o script deteta automaticamente se o Mac tem Apple silicon ou Intel:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- É criada uma ligação para o comando em `~/.local/bin/orchbee` e o instalador acrescenta essa pasta ao `PATH` dos novos terminais: duas linhas em `~/.zshenv` no caso do zsh, ou no ficheiro de início de sessão do bash. Abra um novo terminal para utilizar o `orchbee`; `orchbee uninstall` remove essas linhas. Noutras shells, o instalador mostra a linha a acrescentar.

Limitações conhecidas em macOS:

- Os Mac com Intel são testados apenas em CI.
- As imagens aparecem em terminais compatíveis com o protocolo gráfico Kitty, como o Ghostty e o kitty; o iTerm2 e o Terminal do macOS mostram uma versão mais grosseira, desenhada com carateres.

### Linux: aplicação de ambiente de trabalho, terminal e CLI

Na [página de versões](https://github.com/i-need-token/orchbee/releases), transfira a AppImage ou o pacote Debian que corresponde ao seu processador: `Orchbee-<version>-linux-x86_64.AppImage` ou `Orchbee-<version>-linux-x86_64.deb`; para ARM64, os ficheiros com `linux-aarch64` no nome. Torne a AppImage executável e abra-a, ou instale o pacote em Debian ou Ubuntu com `sudo apt install ./Orchbee-<version>-linux-x86_64.deb`. No primeiro arranque, a aplicação instala o comando `orchbee`, tal como a instalação pelo terminal descrita abaixo.

Ou instale apenas a interface de terminal e a CLI a partir de um terminal; o script deteta automaticamente se o processador é x86_64 ou ARM64:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- Fica tudo na sua pasta pessoal; não são necessários privilégios de root.
- É criada uma ligação para o comando em `~/.local/bin/orchbee` e o instalador acrescenta essa pasta ao `PATH` dos novos terminais: duas linhas em `~/.bashrc` no caso do bash, ou em `~/.zshenv` no caso do zsh. Abra um novo terminal para utilizar o `orchbee`; `orchbee uninstall` remove essas linhas. Noutras shells, o instalador mostra a linha a acrescentar.

Limitações conhecidas em Linux:

- ARM64 é testado apenas em CI.
- O GNOME só mostra o ícone do Orchbee no painel com a extensão AppIndicator, que o Ubuntu já inclui.
- As palavras-passe das máquinas remotas ficam guardadas num porta-chaves do Secret Service, como o GNOME Keyring ou o KWallet; sem um porta-chaves, como acontece num servidor, o Orchbee pede a palavra-passe de cada vez.

### Apenas terminal e CLI

```sh
npm install -g orchbee@next
```

Requer Node.js 22 ou posterior. Instala a interface de terminal e a CLI, sem a aplicação de ambiente de trabalho.

### Iniciar

```sh
orchbee          # abre a interface de terminal
```

Ou abra o **Orchbee** a partir do menu Iniciar no Windows, da pasta Aplicações no macOS ou do menu de aplicações no Linux.

### Atualizar

```sh
orchbee update
```

Instala a versão mais recente ao lado da que já tem. Os terminais e agentes em execução continuam a correr; volte a abrir o Orchbee para utilizar a nova versão. A aplicação de ambiente de trabalho também apresenta **Atualizar** quando há uma versão mais recente pronta. A versão 0.1.0-beta.1 não tem o comando de atualização; a partir dela, instale a versão seguinte manualmente uma única vez, com o instalador ou o npm, como descrito acima.

### Desinstalar

No Windows, remova o Orchbee em **Definições › Aplicações** ou execute `orchbee uninstall`. No macOS, execute `orchbee uninstall` e, em seguida, mova o **Orchbee** da pasta Aplicações para o Lixo. No Linux, execute `orchbee uninstall` e, em seguida, elimine a AppImage ou, no caso do pacote Debian, execute `sudo apt remove orchbee`. Se a instalação foi feita com o npm, execute `orchbee uninstall` e, em seguida, `npm rm -g orchbee`. Os seus dados em `~/.orchbee` são mantidos; acrescente `--delete-data` para os remover também.

<details>
<summary>Compilar a partir do código-fonte</summary>

**Pré-requisitos:** Windows 11, Git, Node.js >=22, Corepack, Rust 1.97.0 através do rustup, Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

Inicie a aplicação de ambiente de trabalho:

```bash
pnpm desktop
```

Compile a interface de terminal para uma pasta e, em seguida, execute o programa que o comando indicar:

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## Tecnologias

- **Rust** — interface de terminal, linha de comandos e serviços em segundo plano
- **Zig** — processo de terminal nativo
- **Ghostty VT** — emulação de terminal
- **Electron** — base da aplicação de ambiente de trabalho
- **React** — interface da aplicação de ambiente de trabalho
- **TypeScript** — código da aplicação de ambiente de trabalho e dos pacotes partilhados
- **WebGPU** — renderização do terminal acelerada por GPU
- **Node.js** — ferramentas do repositório

## Comunidade

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) — comunicação de erros e pedidos de funcionalidades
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
