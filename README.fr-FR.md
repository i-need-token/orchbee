<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**Orchestrez tous vos agents. Un seul espace.**

Lancez Claude Code, Codex, Antigravity CLI et 30 autres agents en même temps, et laissez-les s’orchestrer entre eux.

Gratuit et open source · Windows, macOS et Linux · Sans télémétrie

**[Télécharger pour Windows, macOS et Linux](https://orchbee.com)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[Fonctionnalités](#fonctionnalités) · [Confidentialité](#confidentialité) · [Installation](#installation) · [Technologies](#technologies) · [Communauté](#communauté)

<a href="https://orchbee.com"><img src="resources/readme/hero.webp" alt="L’application Orchbee en trois scènes : Claude Code fait travailler Antigravity CLI et Codex ; une marque jaune indique lequel des cinq agents attend une réponse ; un clic sur une partie d’une page web indique à Claude Code ce qu’il faut modifier" width="838" /></a>

</div>

---

Orchbee est un espace unique où humains et agents IA travaillent côte à côte. Chaque agent s’exécute tel quel dans son propre terminal, bâti sur le cœur de [Ghostty](https://ghostty.org).

**Tout repose sur le multiplexage.** Une session de terminal classique se termine quand sa fenêtre se ferme. Une session Orchbee persiste en arrière-plan, et plusieurs clients peuvent s’y connecter en même temps : l’interface en terminal, l’application de bureau et la ligne de commande affichent et contrôlent la même session en temps réel.

**Orchbee devient ainsi un environnement partagé entre humains et agents.** Tout ce qu’une personne peut y faire, un agent peut le faire aussi avec la ligne de commande `orchbee`. Les agents CLI comme Claude Code, Codex, Antigravity CLI, OpenCode et Pi s’exécutent tels quels et gagnent une capacité qu’ils n’ont pas seuls : **travailler ensemble**.

Orchbee reconnaît plus de 30 agents CLI, montre l’état de chacun d’un coup d’œil et organise le travail par projet dans la barre latérale.

Le nom associe **orch**estrator (chef d’orchestre) et **bee** (abeille) : des ouvrières indépendantes qui agissent comme une seule.

> [!NOTE]
> Orchbee ne remplace pas vos agents. Il leur donne un terminal où ils tournent côte à côte et travaillent ensemble. Vous passez ainsi de **human-in-the-loop** à **human-on-the-loop** : vous supervisez et n’intervenez que si nécessaire. Vous gardez les agents que vous utilisez, avec vos propres comptes et paramètres.

## Fonctionnalités

### Fonctionne avec les agents que vous utilisez déjà

Mêmes installations, mêmes identifiants, mêmes paramètres. Plus de 30 agents au total.

<img src="resources/readme/agents.webp" alt="Les logos de quinze agents : Claude Code, Codex, Antigravity CLI, Grok, Oh My Pi, Pi, OpenCode, GitHub Copilot, Cursor, Cline, Amp, Kilo Code, Kimi, Qwen Code et Kiro CLI" width="838" />

### Dans dix terminaux, il faut chercher. Dans Orchbee, ça saute aux yeux.

L’un de vos agents attend une réponse. Dans la barre latérale, c’est celui qui est en jaune.

<img src="resources/readme/compare.webp" alt="À gauche, des fenêtres de terminal empilées, celle qui pose une question cachée sous les autres ; à droite, les mêmes agents dans la barre latérale d’Orchbee, celui qui pose la question marqué en jaune" width="838" />

### Le terminal devient une conversation

Lisez les réponses de votre agent, voyez les fichiers qu’il a modifiés et approuvez ses commandes. Le terminal reste à un clic.

Pour l’instant, cela ne fonctionne qu’avec Antigravity CLI. Vous le voulez pour un autre agent ? [Dites-le-nous sur GitHub](https://github.com/i-need-token/orchbee/issues/21).

<img src="resources/readme/conversation.webp" alt="L’application Orchbee : Antigravity CLI sous forme de conversation, avec sa réponse, les fichiers qu’il a modifiés, chaque modification ligne par ligne et une commande en attente d’approbation" width="838" />

### Un prompt, 48 sous-agents au travail

Votre agent découpe les grosses tâches et lance lui-même les sous-agents. Chacun a son propre terminal : vous pouvez y jeter un œil ou intervenir à tout moment.

<img src="resources/readme/crew.webp" alt="Un agent de l’application Orchbee qui a réparti 48 modules, avec sous lui, dans la liste, l’état de chaque sous-agent" width="838" />

### Fermez la fenêtre. Reprenez où vous voulez.

Les agents tournent en arrière-plan sur votre ordinateur, pas dans la fenêtre. Rouvrez-les dans l’application ou dans n’importe quel terminal.

<img src="resources/readme/back.webp" alt="Les mêmes agents dans l’application Orchbee et dans un terminal" width="838" />

### Tout le reste, dans la même fenêtre

Branches, revues, serveurs et vos autres ordinateurs, sans changer d’application.

<img src="resources/readme/worktrees.webp" alt="Le formulaire d’un nouvel arbre de travail dans l’application Orchbee, par-dessus la liste des espaces de travail, chacun sur sa propre branche" align="right" width="520" />

#### À chaque tâche sa branche

Ouvrez un arbre de travail Git depuis la barre latérale, et aucun agent ne touche aux fichiers d’un autre. Une fois la fusion faite, supprimez l’arbre et sa branche en même temps.

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Deux terminaux de l’application Orchbee : Codex a lancé Claude Code et Antigravity CLI avec une commande chacun, et Claude Code travaille sur sa partie" align="left" width="520" />

#### Des agents qui pilotent des agents

Avec une seule commande, un agent en lance un autre, lui confie du travail et lit sa réponse.

<br clear="both" />

<img src="resources/readme/search.webp" alt="La recherche dans l’application Orchbee : un mot saisi, puis les agents, l’espace de travail et les fichiers qui y correspondent" align="right" width="520" />

#### Retrouvez tout

Agents, espaces de travail, fichiers et paramètres. Les agents qui vous attendent arrivent en tête.

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="L’application Orchbee pendant le glissement de l’onglet d’un fichier : la moitié inférieure de la page web à côté de l’agent est marquée comme son nouvel emplacement" align="left" width="520" />

#### Mettez tout côte à côte

Agents, fichiers, pages web et terminaux : tout est un onglet. Faites-en glisser un vers un bord pour diviser la fenêtre, ou laissez-le flotter par-dessus.

<br clear="both" />

<img src="resources/readme/review.webp" alt="Les modifications d’un fichier, ligne par ligne, à côté de la liste de tous les fichiers modifiés dans l’application Orchbee" align="right" width="520" />

#### Relisez chaque modification avant de livrer

Parcourez ce qu’un agent a modifié, fichier par fichier, et faites le commit sur place.

<br clear="both" />

<img src="resources/readme/ports.webp" alt="Les serveurs actifs de chaque espace de travail dans l’application Orchbee, avec leurs ports et le bouton pour en arrêter un" align="left" width="520" />

#### Sachez ce qui tourne, et où

Tous les serveurs lancés par vos agents, par espace de travail. Arrêtez celui que vous aviez oublié.

<br clear="both" />

<img src="resources/readme/machines.webp" alt="Le menu d’un espace de travail dans l’application Orchbee : trois ordinateurs au choix, avec le CPU, la mémoire et le disque disponibles sur chacun" align="right" width="520" />

#### Utilisez aussi vos autres ordinateurs

Ajoutez n’importe quelle machine accessible via SSH. Ses agents apparaissent dans la même liste.

<br clear="both" />

<img src="resources/readme/graph.webp" alt="Les commits de toutes les branches réunis en un seul graphe dans l’application Orchbee, avec le menu d’une branche" align="left" width="520" />

#### Toutes les branches d’un coup d’œil

Comparez, fusionnez et rebasez les branches de vos agents directement dans le graphe.

<br clear="both" />

### À votre image

Dix thèmes clairs, dix thèmes sombres et la couleur du thème de votre choix. Utilisez-en un le jour et un autre la nuit.

<img src="resources/readme/themes.webp" alt="L’application Orchbee dans plusieurs thèmes de couleurs clairs" width="838" />

## Confidentialité

Le terminal Orchbee n’utilise pas de télémétrie et n’en utilisera jamais. Nous n’envoyons aucune donnée d’utilisation à des fins d’analyse, ne suivons pas le comportement des utilisateurs et n’envoyons aucun rapport de plantage automatique. La télémétrie anonyme et la télémétrie sur consentement (opt-in) sont elles aussi interdites.

## Installation

> [!IMPORTANT]
> Orchbee fonctionne sous Windows (x86_64), sous macOS 13 ou version ultérieure (puce Apple et Intel) et sous Linux (x86_64 et ARM64).

### Windows : application de bureau, terminal et CLI

Téléchargez `Orchbee-<version>-windows-x86_64-setup.exe` depuis la [page des versions](https://github.com/i-need-token/orchbee/releases) et exécutez-le.

- S’installe pour l’utilisateur actuel uniquement, sans droits d’administrateur.
- Ajoute la commande `orchbee` à votre `Path`. Ouvrez un nouveau terminal pour l’utiliser.
- Le programme d’installation n’est pas encore signé, Windows SmartScreen peut donc vous demander de confirmer.

Vous pouvez aussi installer uniquement l’interface en terminal et la CLI depuis PowerShell :

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS : application de bureau, terminal et CLI

Téléchargez l’image disque adaptée à la puce de votre Mac depuis la [page des versions](https://github.com/i-need-token/orchbee/releases) : `Orchbee-<version>-macos-aarch64.dmg` pour une puce Apple, `Orchbee-<version>-macos-x86_64.dmg` pour Intel. Ouvrez-la et faites glisser **Orchbee** dans le dossier Applications. Au premier démarrage, l’application installe la commande `orchbee`, comme le fait l’installation depuis un terminal ci-dessous.

Vous pouvez aussi installer uniquement l’interface en terminal et la CLI depuis un terminal ; le script détecte automatiquement s’il s’agit d’une puce Apple ou Intel :

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- Un lien vers la commande est créé à l’emplacement `~/.local/bin/orchbee`, et le script d’installation ajoute ce dossier au `PATH` des nouveaux terminaux : deux lignes dans `~/.zshenv` pour zsh, ou dans le fichier de connexion de bash. Ouvrez un nouveau terminal pour utiliser `orchbee` ; `orchbee uninstall` retire ces lignes. Pour un autre shell, le script affiche la ligne à ajouter.

Limites connues sous macOS :

- Les Mac Intel ne sont testés qu’en CI.
- Les images s’affichent dans les terminaux compatibles avec le protocole graphique de Kitty, comme Ghostty et kitty ; iTerm2 et l’application Terminal de macOS affichent une image plus grossière, composée de cellules de caractères.

### Linux : application de bureau, terminal et CLI

Téléchargez l’AppImage ou le paquet Debian adapté à votre processeur depuis la [page des versions](https://github.com/i-need-token/orchbee/releases) : `Orchbee-<version>-linux-x86_64.AppImage` ou `Orchbee-<version>-linux-x86_64.deb`, et les fichiers `linux-aarch64` pour ARM64. Rendez l’AppImage exécutable et ouvrez-la, ou installez le paquet sur Debian ou Ubuntu avec `sudo apt install ./Orchbee-<version>-linux-x86_64.deb`. Au premier démarrage, l’application installe la commande `orchbee`, comme le fait l’installation depuis un terminal ci-dessous.

Vous pouvez aussi installer uniquement l’interface en terminal et la CLI depuis un terminal ; le script détecte automatiquement s’il s’agit de x86_64 ou d’ARM64 :

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- Tout est placé dans votre dossier personnel, sans droits root.
- Un lien vers la commande est créé à l’emplacement `~/.local/bin/orchbee`, et le script d’installation ajoute ce dossier au `PATH` des nouveaux terminaux : deux lignes dans `~/.bashrc` pour bash, ou dans `~/.zshenv` pour zsh. Ouvrez un nouveau terminal pour utiliser `orchbee` ; `orchbee uninstall` retire ces lignes. Pour un autre shell, le script affiche la ligne à ajouter.

Limites connues sous Linux :

- ARM64 n’est testé qu’en CI.
- GNOME n’affiche l’icône d’Orchbee dans la barre supérieure qu’avec l’extension AppIndicator, incluse dans Ubuntu.
- Les mots de passe des machines distantes sont mémorisés dans un trousseau Secret Service, comme GNOME Keyring ou KWallet ; sans trousseau, par exemple sur un serveur, Orchbee les demande à chaque fois.

### Terminal et CLI uniquement

```sh
npm install -g orchbee@next
```

Nécessite Node.js 22 ou version ultérieure. Cette commande installe l’interface en terminal et la CLI, sans l’application de bureau.

### Démarrer

```sh
orchbee          # ouvrir l’interface en terminal
```

Vous pouvez aussi ouvrir **Orchbee** depuis le menu Démarrer sous Windows, depuis le dossier Applications sous macOS ou depuis le menu des applications sous Linux.

### Mettre à jour

```sh
orchbee update
```

Installe la dernière version à côté de celle que vous avez. Les terminaux et les agents en cours d’exécution continuent de tourner ; rouvrez Orchbee pour utiliser la nouvelle version. L’application de bureau propose aussi **Mettre à jour** lorsqu’une version plus récente est prête. La version 0.1.0-beta.1 n’a pas de commande de mise à jour : depuis celle-ci, installez une fois la version suivante à la main, avec le programme d’installation ou npm, comme ci-dessus.

### Désinstaller

Sous Windows, désinstallez Orchbee depuis **Paramètres › Applications**, ou exécutez `orchbee uninstall`. Sous macOS, exécutez `orchbee uninstall`, puis faites glisser **Orchbee** du dossier Applications vers la Corbeille. Sous Linux, exécutez `orchbee uninstall`, puis supprimez l’AppImage ou, pour le paquet Debian, exécutez `sudo apt remove orchbee`. Pour une installation avec npm, exécutez `orchbee uninstall`, puis `npm rm -g orchbee`. Vos données dans `~/.orchbee` sont conservées ; ajoutez `--delete-data` pour les supprimer aussi.

<details>
<summary>Compiler à partir du code source</summary>

**Prérequis :** Windows 11, Git, Node.js >=22, Corepack, Rust 1.97.0 via rustup, Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

Lancez l’application de bureau :

```bash
pnpm desktop
```

Compilez l’interface en terminal dans un dossier, puis exécutez le programme indiqué par la commande :

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## Technologies

- **Rust** : interface en terminal, ligne de commande et services en arrière-plan
- **Zig** : processus de terminal natif
- **Ghostty VT** : émulation de terminal
- **Electron** : structure de l’application de bureau
- **React** : interface de l’application de bureau
- **TypeScript** : code de l’application de bureau et des paquets partagés
- **WebGPU** : rendu du terminal accéléré par le GPU
- **Node.js** : outillage du dépôt

## Communauté

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) : rapports de bugs et demandes de fonctionnalités
- [Politique de sécurité](SECURITY.md) : signalement confidentiel des vulnérabilités

## Historique des étoiles

<a href="https://www.star-history.com/?repos=i-need-token%2Forchbee&type=date&logscale=&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
   <img alt="Graphique de l’historique des étoiles" src="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
 </picture>
</a>

## Licence

[MIT](LICENSE). Les composants tiers sont répertoriés dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
