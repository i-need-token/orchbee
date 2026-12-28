<div align="center">

<img src="resources/icon.svg" alt="" align="center" height="64" />

# Orchbee

**Orquesta todos tus agentes. Un solo espacio.**

Ejecuta Claude Code, Codex, Antigravity CLI y 30 más a la vez, y deja que se orquesten entre sí.

Gratuito y de código abierto · Windows, macOS y Linux · Sin telemetría

**[Descargar para Windows, macOS y Linux](https://orchbee.com)**

[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE) [![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org) [![Zig](https://img.shields.io/badge/Zig-F7A41D?style=flat-square&logo=zig&logoColor=white)](https://ziglang.org) [![TypeScript](https://img.shields.io/badge/TypeScript-blue?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Electron](https://img.shields.io/badge/Electron-47848C?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Deutsch](README.de-DE.md) · [Español](README.es-ES.md) · [Français](README.fr-FR.md) · [Português (Brasil)](README.pt-BR.md) · [Português (Portugal)](README.pt-PT.md)

[Características](#características) · [Privacidad](#privacidad) · [Instalación](#instalación) · [Tecnologías](#tecnologías) · [Comunidad](#comunidad)

<a href="https://orchbee.com"><img src="resources/readme/hero.webp" alt="La aplicación Orchbee en tres escenas: Claude Code pone a trabajar a Antigravity CLI y a Codex; una marca amarilla muestra cuál de los cinco agentes necesita una respuesta; un clic en una parte de una página web le indica a Claude Code qué cambiar" width="838" /></a>

</div>

---

Orchbee es un único espacio donde las personas y los agentes de IA trabajan codo con codo. Cada agente se ejecuta sin modificaciones en su propio terminal, construido sobre el núcleo de [Ghostty](https://ghostty.org).

**Su esencia es la multiplexación.** Una sesión de terminal convencional termina al cerrar su ventana. Una sesión de Orchbee persiste en segundo plano y admite varios clientes conectados a la vez: la interfaz de terminal, la aplicación de escritorio y la línea de comandos muestran y controlan la misma sesión en tiempo real.

**Eso convierte a Orchbee en un entorno compartido por personas y agentes.** Todo lo que puede hacer una persona también puede hacerlo un agente mediante la línea de comandos `orchbee`. Los agentes de CLI como Claude Code, Codex, Antigravity CLI, OpenCode y Pi se ejecutan sin modificaciones y adquieren una capacidad que no tienen por sí solos: **la de trabajar juntos**.

Orchbee reconoce más de 30 CLI de agentes, muestra de un vistazo el estado de cada uno y organiza el trabajo por proyectos en la barra lateral.

El nombre combina **orch**estrator (orquestador) con **bee** (abeja): trabajadoras independientes que se coordinan como una sola.

> [!NOTE]
> Orchbee no sustituye a tus agentes. Les da un terminal donde se ejecutan en paralelo y trabajan juntos, para que pases de **human-in-the-loop** a **human-on-the-loop**: tú supervisas y solo intervienes cuando hace falta. Conservas los agentes que usas, con tus propias cuentas y tu configuración.

## Características

### Funciona con los agentes que ya usas

La misma instalación, las mismas cuentas, la misma configuración. Más de 30 agentes en total.

<img src="resources/readme/agents.webp" alt="Los logotipos de quince agentes: Claude Code, Codex, Antigravity CLI, Grok, Oh My Pi, Pi, OpenCode, GitHub Copilot, Cursor, Cline, Amp, Kilo Code, Kimi, Qwen Code y Kiro CLI" width="838" />

### Con diez terminales, te toca buscar. En Orchbee, lo ves a la primera.

Uno de tus agentes está esperando una respuesta. En la barra lateral, es el amarillo.

<img src="resources/readme/compare.webp" alt="A la izquierda, ventanas de terminal amontonadas, con la que hace una pregunta tapada por las demás; a la derecha, los mismos agentes en la barra lateral de Orchbee, con el que pregunta marcado en amarillo" width="838" />

### Convierte el terminal en un chat

Lee las respuestas de tu agente, mira qué archivos ha cambiado y aprueba sus comandos. El terminal siempre está a un clic.

De momento, solo funciona con Antigravity CLI. ¿Lo quieres para otro agente? [Dínoslo en GitHub](https://github.com/i-need-token/orchbee/issues/21).

<img src="resources/readme/conversation.webp" alt="La aplicación Orchbee: Antigravity CLI en forma de conversación, con su respuesta, los archivos que ha cambiado, cada cambio línea por línea y un comando que espera aprobación" width="838" />

### Un prompt, 48 subagentes trabajando

Tu agente divide los trabajos grandes e inicia él mismo los subagentes. Cada uno tiene su propio terminal, así que puedes echar un vistazo o intervenir cuando quieras.

<img src="resources/readme/crew.webp" alt="Un agente en la aplicación Orchbee que ha repartido 48 módulos, con el estado de cada subagente debajo de él en la lista" width="838" />

### Cierra la ventana. Continúa donde quieras.

Los agentes se ejecutan en segundo plano en tu ordenador, no en la ventana. Vuelve a abrirlos en la aplicación o en cualquier terminal.

<img src="resources/readme/back.webp" alt="Los mismos agentes en la aplicación Orchbee y en un terminal" width="838" />

### Todo lo demás, en la misma ventana

Ramas, revisiones, servidores y tus otros ordenadores, sin cambiar de aplicación.

<img src="resources/readme/worktrees.webp" alt="El formulario de un árbol de trabajo nuevo en la aplicación Orchbee, sobre la lista de espacios de trabajo, cada uno en su propia rama" align="right" width="520" />

#### Dale a cada tarea su propia rama

Abre un árbol de trabajo de Git desde la barra lateral y ningún agente tocará los archivos de otro. Una vez combinado, quítalo junto con su rama.

<br clear="both" />

<img src="resources/readme/commands.webp" alt="Dos terminales de la aplicación Orchbee: Codex ha iniciado Claude Code y Antigravity CLI con un comando para cada uno, y Claude Code trabaja en su parte" align="left" width="520" />

#### Un agente puede dirigir a otros

Con un solo comando, un agente inicia otro, le pasa trabajo y lee su respuesta.

<br clear="both" />

<img src="resources/readme/search.webp" alt="La búsqueda en la aplicación Orchbee: una palabra escrita y los agentes, el espacio de trabajo y los archivos que coinciden con ella" align="right" width="520" />

#### Encuentra lo que sea

Agentes, espacios de trabajo, archivos y configuración. Los agentes que te esperan aparecen primero.

<br clear="both" />

<img src="resources/readme/tabs.webp" alt="La aplicación Orchbee mientras se arrastra la pestaña de un archivo: la mitad inferior de la página web situada junto al agente aparece marcada como su nuevo sitio" align="left" width="520" />

#### Pon lo que quieras lado a lado

Agentes, archivos, páginas web y terminales: todo son pestañas. Arrastra una a un borde para dividir la ventana o déjala flotando por encima.

<br clear="both" />

<img src="resources/readme/review.webp" alt="Los cambios de un archivo, línea por línea, junto a la lista de todos los archivos cambiados en la aplicación Orchbee" align="right" width="520" />

#### Revisa cada cambio antes de publicarlo

Repasa archivo por archivo lo que ha cambiado un agente y confirma los cambios ahí mismo.

<br clear="both" />

<img src="resources/readme/ports.webp" alt="Los servidores en ejecución en cada espacio de trabajo en la aplicación Orchbee, con sus puertos y el botón para detener uno" align="left" width="520" />

#### Controla qué se ejecuta y dónde

Todos los servidores que han iniciado tus agentes, por espacio de trabajo. Detén el que se te había olvidado.

<br clear="both" />

<img src="resources/readme/machines.webp" alt="El menú de un espacio de trabajo en la aplicación Orchbee: tres ordenadores para elegir, con la CPU, la memoria y el disco que tiene libres cada uno" align="right" width="520" />

#### Usa también tus otros ordenadores

Añade cualquier máquina a la que accedas por SSH. Sus agentes aparecen en la misma lista.

<br clear="both" />

<img src="resources/readme/graph.webp" alt="Las confirmaciones de todas las ramas en un solo gráfico en la aplicación Orchbee y el menú de una rama" align="left" width="520" />

#### Todas las ramas, a la vista

Compara, combina y cambia de base las ramas de tus agentes en el propio gráfico.

<br clear="both" />

### Dale tu propio estilo

Diez temas claros, diez oscuros y el color del tema que quieras. Usa uno de día y otro de noche.

<img src="resources/readme/themes.webp" alt="La aplicación Orchbee con varios temas claros" width="838" />

## Privacidad

El terminal Orchbee no usa telemetría ni la usará nunca. No subimos datos de uso para análisis, no rastreamos el comportamiento de los usuarios ni enviamos informes automáticos de fallos. También están prohibidas la telemetría anónima y la de activación voluntaria.

## Instalación

> [!IMPORTANT]
> Orchbee funciona en Windows (x86_64), en macOS 13 o posterior (Apple silicon e Intel) y en Linux (x86_64 y ARM64).

### Windows: aplicación de escritorio, terminal y CLI

Descarga `Orchbee-<version>-windows-x86_64-setup.exe` desde la [página de versiones](https://github.com/i-need-token/orchbee/releases) y ejecútalo.

- Se instala solo para el usuario actual, sin necesidad de permisos de administrador.
- Añade el comando `orchbee` a tu `Path`. Abre un terminal nuevo para usarlo.
- El instalador aún no tiene firma de código, así que es posible que Windows SmartScreen te pida confirmación.

O instala solo la interfaz de terminal y la CLI desde PowerShell:

```powershell
irm https://orchbee.com/install.ps1 | iex
```

### macOS: aplicación de escritorio, terminal y CLI

Descarga la imagen de disco que corresponda al chip de tu Mac desde la [página de versiones](https://github.com/i-need-token/orchbee/releases): `Orchbee-<version>-macos-aarch64.dmg` para Apple silicon, `Orchbee-<version>-macos-x86_64.dmg` para Intel. Ábrela y arrastra **Orchbee** a Aplicaciones. La primera vez que se inicia, Orchbee instala el comando `orchbee` igual que la instalación desde el terminal que se explica a continuación.

O instala solo la interfaz de terminal y la CLI desde un terminal; el script detecta automáticamente si el chip es Apple silicon o Intel:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- El comando se enlaza en `~/.local/bin/orchbee`, y el instalador añade esa carpeta al `PATH` de los terminales nuevos: dos líneas en `~/.zshenv` para zsh, o en el archivo de inicio de sesión de bash. Abre un terminal nuevo para usar `orchbee`; `orchbee uninstall` quita esas líneas. Para cualquier otro shell, muestra la línea que hay que añadir.

Limitaciones conocidas en macOS:

- Los Mac con Intel solo se prueban en CI.
- Las imágenes se muestran en los terminales compatibles con el protocolo gráfico de Kitty, como Ghostty y kitty; iTerm2 y la app Terminal de macOS muestran una versión más tosca, dibujada con celdas de texto.

### Linux: aplicación de escritorio, terminal y CLI

Descarga el AppImage o el paquete Debian que corresponda a tu procesador desde la [página de versiones](https://github.com/i-need-token/orchbee/releases): `Orchbee-<version>-linux-x86_64.AppImage` o `Orchbee-<version>-linux-x86_64.deb`, y `linux-aarch64` para ARM64. Haz ejecutable el AppImage y ábrelo, o instala el paquete en Debian o Ubuntu con `sudo apt install ./Orchbee-<version>-linux-x86_64.deb`. La primera vez que se inicia, Orchbee instala el comando `orchbee` igual que la instalación desde el terminal que se explica a continuación.

O instala solo la interfaz de terminal y la CLI desde un terminal; el script detecta automáticamente si el procesador es x86_64 o ARM64:

```sh
curl -fsSL https://orchbee.com/install.sh | sh
```

- Todo se instala en tu carpeta personal; no hace falta ser root.
- El comando se enlaza en `~/.local/bin/orchbee`, y el instalador añade esa carpeta al `PATH` de los terminales nuevos: dos líneas en `~/.bashrc` para bash, o en `~/.zshenv` para zsh. Abre un terminal nuevo para usar `orchbee`; `orchbee uninstall` quita esas líneas. Para cualquier otro shell, muestra la línea que hay que añadir.

Limitaciones conocidas en Linux:

- ARM64 solo se prueba en CI.
- GNOME solo muestra el icono de Orchbee en el panel con la extensión AppIndicator, que Ubuntu ya incluye.
- Las contraseñas de las máquinas remotas se guardan en un llavero de Secret Service, como GNOME Keyring o KWallet; si no hay ninguno, como suele ocurrir en un servidor, Orchbee las pide cada vez.

### Solo terminal y CLI

```sh
npm install -g orchbee@next
```

Requiere Node.js 22 o posterior. Instala la interfaz de terminal y la CLI, sin la aplicación de escritorio.

### Iniciar

```sh
orchbee          # abre la interfaz de terminal
```

O abre **Orchbee** desde el menú Inicio en Windows, desde Aplicaciones en macOS o desde el menú de aplicaciones en Linux.

### Actualizar

```sh
orchbee update
```

Instala la versión más reciente junto a la que ya tienes. Los terminales y los agentes en ejecución siguen funcionando; vuelve a abrir Orchbee para usar la nueva. La aplicación de escritorio también ofrece **Actualizar** cuando hay una versión más reciente lista. La versión 0.1.0-beta.1 no tiene comando de actualización, así que, si es la que usas, instala la siguiente a mano una sola vez, con el instalador o con npm, como se indica más arriba.

### Desinstalar

En Windows, desinstala Orchbee desde **Configuración › Aplicaciones** o ejecuta `orchbee uninstall`. En macOS, ejecuta `orchbee uninstall` y después mueve **Orchbee** de Aplicaciones a la Papelera. En Linux, ejecuta `orchbee uninstall` y después elimina el AppImage o, si instalaste el paquete Debian, ejecuta `sudo apt remove orchbee`. Si lo instalaste con npm, ejecuta `orchbee uninstall` y después `npm rm -g orchbee`. Tus datos de `~/.orchbee` se conservan; añade `--delete-data` para eliminarlos también.

<details>
<summary>Compilar desde el código fuente</summary>

**Requisitos previos:** Windows 11, Git, Node.js >=22, Corepack, Rust 1.97.0 mediante rustup, Zig 0.16.0

```bash
git clone https://github.com/i-need-token/orchbee.git
cd orchbee
corepack enable
pnpm install
```

Inicia la aplicación de escritorio:

```bash
pnpm desktop
```

Compila la interfaz de terminal en una carpeta y ejecuta después el programa que indica el comando:

```powershell
node scripts/stage-local-runtime.mjs --output "$env:LOCALAPPDATA\OrchbeeNative"
```

</details>

## Tecnologías

- **Rust** — interfaz de terminal, línea de comandos y servicios en segundo plano
- **Zig** — proceso nativo de terminal
- **Ghostty VT** — emulación de terminal
- **Electron** — base de la aplicación de escritorio
- **React** — interfaz de escritorio
- **TypeScript** — código de la aplicación de escritorio y de los paquetes compartidos
- **WebGPU** — renderizado del terminal acelerado por GPU
- **Node.js** — herramientas del repositorio

## Comunidad

- [GitHub Issues](https://github.com/i-need-token/orchbee/issues) — informes de errores y peticiones de funciones
- [Política de seguridad](SECURITY.md) — notificación privada de vulnerabilidades

## Historial de estrellas

<a href="https://www.star-history.com/?repos=i-need-token%2Forchbee&type=date&logscale=&legend=bottom-right">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&theme=dark&legend=bottom-right" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
   <img alt="Gráfico del historial de estrellas" src="https://api.star-history.com/chart?repos=i-need-token/orchbee&type=date&legend=bottom-right" />
 </picture>
</a>

## Licencia

[MIT](LICENSE). Los componentes de terceros se enumeran en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
