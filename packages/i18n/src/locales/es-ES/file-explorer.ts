import type { FileExplorerMessageId } from '../en-US';

export const esESFileExplorerMessages = {
	'fileExplorer.actions.addToConversation': 'Añadir a la conversación',
	'fileExplorer.actions.collapse': 'Contraer carpetas en el Explorador',
	'fileExplorer.actions.compareSelected': 'Comparar seleccionados',
	'fileExplorer.actions.compareWithSelected': 'Comparar con seleccionado',
	'fileExplorer.actions.copy': 'Copiar',
	'fileExplorer.actions.copyPath': 'Copiar ruta de acceso',
	'fileExplorer.actions.copyRelativePath': 'Copiar ruta de acceso relativa',
	'fileExplorer.actions.cut': 'Cortar',
	'fileExplorer.actions.delete': 'Eliminar',
	'fileExplorer.actions.deletePermanently': 'Eliminar permanentemente',
	'fileExplorer.actions.download': 'Descargar…',
	'fileExplorer.actions.findInFolder': 'Buscar en carpeta…',
	'fileExplorer.actions.insertPaths': 'Insertar ruta en el terminal',
	'fileExplorer.actions.newFile': 'Nuevo archivo…',
	'fileExplorer.actions.newFolder': 'Nueva carpeta…',
	'fileExplorer.actions.openContainingFolder': 'Abrir carpeta contenedora',
	'fileExplorer.actions.openInTerminal': 'Abrir en terminal integrado',
	'fileExplorer.actions.openTimeline': 'Abrir escala de tiempo',
	'fileExplorer.actions.openToSide': 'Abrir en el lateral',
	'fileExplorer.actions.openWith': 'Abrir con…',
	'fileExplorer.actions.paste': 'Pegar',
	'fileExplorer.actions.redo': 'Rehacer',
	'fileExplorer.actions.refresh': 'Actualizar el Explorador',
	'fileExplorer.actions.rename': 'Cambiar nombre…',
	'fileExplorer.actions.revealInOS':
		'{system, select, windows {Mostrar en el Explorador de archivos} macos {Mostrar en Finder} other {Abrir carpeta contenedora}}',
	'fileExplorer.actions.selectForCompare': 'Seleccionar para comparar',
	'fileExplorer.actions.undo': 'Deshacer',
	'fileExplorer.copy.failed': 'No se puede copiar «{name}» ({reason})',
	'fileExplorer.create.failed': 'No se puede crear «{name}» ({reason})',
	'fileExplorer.create.retry': 'Reintentar',
	'fileExplorer.decorations.containsEmphasizedItems': 'Contiene elementos resaltados',
	'fileExplorer.decorations.symbolicLink': 'Enlace simbólico',
	'fileExplorer.decorations.unknownType': 'Tipo de archivo desconocido',
	'fileExplorer.delete.confirm': 'Eliminar',
	'fileExplorer.delete.continue': 'Continuar',
	'fileExplorer.delete.failed': 'No se puede eliminar «{name}» ({reason})',
	'fileExplorer.delete.moveToTrash':
		'{os, select, windows {Mover a la Papelera de reciclaje} other {Mover a la Papelera}}',
	'fileExplorer.delete.permanentlyQuestion':
		'{shape, select, mixed {¿Seguro que quieres eliminar permanentemente los siguientes {count} archivos o directorios y su contenido?} folders {¿Seguro que quieres eliminar permanentemente los siguientes {count} directorios y su contenido?} files {¿Seguro que quieres eliminar permanentemente los siguientes {count} archivos?} folder {¿Seguro que quieres eliminar permanentemente «{name}» y su contenido?} other {¿Seguro que quieres eliminar permanentemente «{name}»?}}',
	'fileExplorer.delete.question':
		'{shape, select, mixed {¿Seguro que quieres eliminar los siguientes {count} archivos o directorios y su contenido?} folders {¿Seguro que quieres eliminar los siguientes {count} directorios y su contenido?} files {¿Seguro que quieres eliminar los siguientes {count} archivos?} folder {¿Seguro que quieres eliminar «{name}» y su contenido?} other {¿Seguro que quieres eliminar «{name}»?}}',
	'fileExplorer.delete.readOnly':
		'{shape, select, several {Vas a eliminar archivos configurados como de solo lectura. ¿Quieres continuar?} folder {Vas a eliminar una carpeta, {name}, configurada como de solo lectura. ¿Quieres continuar?} other {Vas a eliminar un archivo, {name}, configurado como de solo lectura. ¿Quieres continuar?}}',
	'fileExplorer.delete.readOnlyDetail': 'Si continúas, se ignorará la protección de solo lectura.',
	'fileExplorer.delete.restoreFromTrash':
		'{os, select, windows {{count, plural, =1 {Puedes restaurar este archivo desde la Papelera de reciclaje.} other {Puedes restaurar estos archivos desde la Papelera de reciclaje.}}} other {{count, plural, =1 {Puedes restaurar este archivo desde la Papelera.} other {Puedes restaurar estos archivos desde la Papelera.}}}}',
	'fileExplorer.delete.restoreWithUndo':
		'{count, plural, =1 {Puedes restaurar este archivo con el comando Deshacer.} other {Puedes restaurar estos archivos con el comando Deshacer.}}',
	'fileExplorer.delete.retry': 'Reintentar',
	'fileExplorer.delete.trashFailed':
		'{os, select, windows {No se pudo eliminar con la Papelera de reciclaje. ¿Quieres eliminarlo permanentemente?} other {No se pudo eliminar con la Papelera. ¿Quieres eliminarlo permanentemente?}}',
	'fileExplorer.delete.trashFailedConfirm': 'Eliminar permanentemente',
	'fileExplorer.delete.unsaved':
		'{shape, select, several {Vas a eliminar archivos con cambios sin guardar. ¿Quieres continuar?} folder {{count, plural, =1 {Vas a eliminar una carpeta, {name}, con cambios sin guardar en 1 archivo. ¿Quieres continuar?} other {Vas a eliminar una carpeta, {name}, con cambios sin guardar en # archivos. ¿Quieres continuar?}}} other {Vas a eliminar {name}, que tiene cambios sin guardar. ¿Quieres continuar?}}',
	'fileExplorer.delete.unsavedDetail': 'Si no los guardas, se perderán los cambios.',
	'fileExplorer.empty.noDirectory': 'No hay ningún directorio configurado.',
	'fileExplorer.download.confirm': 'Descargar',
	'fileExplorer.download.failed': 'No se puede descargar «{name}» ({reason})',
	'fileExplorer.download.leftOut':
		'{count, plural, =1 {No se descargó «{name}» de «{folder}».} other {No se descargaron # elementos de «{folder}», entre ellos «{name}».}}',
	'fileExplorer.download.title': 'Elegir dónde descargar',
	'fileExplorer.find.folderMatches':
		'{count, plural, =1 {El directorio contiene 1 coincidencia} other {El directorio contiene # coincidencias}}',
	'fileExplorer.find.subset':
		'El conjunto de resultados solo contiene un subconjunto de todas las coincidencias. Concreta más la búsqueda para acotar los resultados.',
	'fileExplorer.folder.unreadable': 'No se puede leer la carpeta {name} ({reason})',
	'fileExplorer.import.foldersConfirm':
		'{count, plural, =1 {Copiar carpeta} other {Copiar carpetas}}',
	'fileExplorer.import.foldersQuestion':
		'{count, plural, =1 {¿Seguro que quieres copiar «{name}»?} other {¿Seguro que quieres copiar las carpetas?}}',
	'fileExplorer.import.unreadable':
		'{count, plural, =1 {No se pudo acceder al archivo soltado para importarlo.} other {No se pudo acceder a algunos o todos los archivos soltados para importarlos.}}',
	'fileExplorer.leave.confirm': 'Salir',
	'fileExplorer.leave.inProgress': '«{label}» está en curso.',
	'fileExplorer.leave.question': '¿Seguro que quieres salir?',
	'fileExplorer.merge.confirm': 'Combinar',
	'fileExplorer.merge.detail':
		'Al combinar se une el contenido de las carpetas y se reemplazan los archivos con el mismo nombre. ¡Esta acción es irreversible!',
	'fileExplorer.merge.question':
		'{count, plural, =1 {Ya existe una carpeta llamada «{name}» en la carpeta de destino. ¿Quieres combinarla o reemplazarla?} other {Los siguientes # archivos o carpetas ya existen en la carpeta de destino. ¿Quieres combinarlos o reemplazarlos?}}',
	'fileExplorer.move.confirm': 'Mover',
	'fileExplorer.move.failed': 'No se puede mover «{name}» ({reason})',
	'fileExplorer.move.question':
		'{count, plural, =1 {¿Seguro que quieres mover «{name}» a «{folder}»?} other {¿Seguro que quieres mover los siguientes # archivos a «{folder}»?}}',
	'fileExplorer.mutationFailure.busy': 'otro programa lo está usando',
	'fileExplorer.mutationFailure.diskFull': 'el disco está lleno',
	'fileExplorer.mutationFailure.exists': 'ya existe un archivo o una carpeta con ese nombre',
	'fileExplorer.mutationFailure.expired': 'ya no se conserva lo que necesita',
	'fileExplorer.mutationFailure.intoItself': 'se copiaría sobre sí mismo o dentro de sí mismo',
	'fileExplorer.mutationFailure.invalidName': 'el nombre no es válido',
	'fileExplorer.mutationFailure.outsideScope':
		'está fuera de las carpetas que Orchbee puede modificar aquí',
	'fileExplorer.mutationFailure.readOnly': 'es de solo lectura',
	'fileExplorer.mutationFailure.replacesItsFolder': 'reemplazaría la carpeta en la que está',
	'fileExplorer.mutationFailure.timeout': 'la máquina tardó demasiado en responder',
	'fileExplorer.mutationFailure.tooManyFiles': 'hay demasiados archivos',
	'fileExplorer.mutationFailure.trash': 'la papelera no lo aceptó',
	'fileExplorer.name.empty': 'Se debe proporcionar un nombre de archivo o carpeta.',
	'fileExplorer.name.exists':
		'Ya existe un archivo o una carpeta <b>{name}</b> en esta ubicación. Elige un nombre diferente.',
	'fileExplorer.name.invalid':
		'El nombre <b>{name}</b> no es válido como nombre de archivo o carpeta. Elige un nombre diferente.',
	'fileExplorer.name.slash': 'Un nombre de archivo o carpeta no puede empezar por una barra.',
	'fileExplorer.name.whitespace':
		'Se detectaron espacios en blanco al principio o al final del nombre de archivo o carpeta.',
	'fileExplorer.nameInput.label':
		'Escribe el nombre del archivo. Pulsa Enter para confirmar o Esc para cancelar.',
	'fileExplorer.paste.ancestor':
		'El archivo que se va a pegar es un antecesor de la carpeta de destino',
	'fileExplorer.paste.confirm': 'Pegar',
	'fileExplorer.paste.failed': 'No se puede pegar «{name}» ({reason})',
	'fileExplorer.paste.question':
		'{count, plural, =1 {¿Seguro que quieres pegar «{name}»?} other {¿Seguro que quieres pegar los siguientes # elementos?}}',
	'fileExplorer.progress.copying':
		'{shape, select, folders {Copiando {count} carpetas} files {Copiando {count} archivos} other {Copiando {count} archivos y carpetas}}',
	'fileExplorer.progress.downloading': 'Descargando {name}',
	'fileExplorer.progress.importing':
		'{count, plural, =1 {Copiando {name}} other {Copiando # recursos}}',
	'fileExplorer.progress.label': 'Cargando carpetas',
	'fileExplorer.progress.moving':
		'{shape, select, folders {Moviendo {count} carpetas} files {Moviendo {count} archivos} other {Moviendo {count} archivos y carpetas}}',
	'fileExplorer.progress.pasting':
		'{count, plural, =1 {Copiando {name}} other {Copiando # archivos}}',
	'fileExplorer.question.cancel': 'Cancelar',
	'fileExplorer.question.doNotAskAgain': 'No volver a preguntar',
	'fileExplorer.question.irreversible': '¡Esta acción es irreversible!',
	'fileExplorer.question.moreFiles':
		'{count, plural, =1 {…1 archivo adicional no mostrado} other {…# archivos adicionales no mostrados}}',
	'fileExplorer.readFailure.disconnected': 'la máquina está desconectada',
	'fileExplorer.readFailure.failed': 'se produjo un error inesperado',
	'fileExplorer.readFailure.notDirectory': 'no es una carpeta',
	'fileExplorer.readFailure.notFound': 'no existe',
	'fileExplorer.readFailure.permissionDenied': 'permiso denegado',
	'fileExplorer.readFailure.timeout': 'la carpeta tardó demasiado en responder',
	'fileExplorer.readFailure.unavailable': 'los archivos de esta máquina no están disponibles',
	'fileExplorer.readFailure.unsupportedLocation': 'no se admite este tipo de ubicación',
	'fileExplorer.redo.failed': 'No se puede rehacer «{label}» ({reason})',
	'fileExplorer.rename.failed': 'No se puede cambiar el nombre de «{name}» ({reason})',
	'fileExplorer.replace.confirm': 'Reemplazar',
	'fileExplorer.replace.question':
		'{count, plural, =1 {Ya existe un archivo o una carpeta llamado «{name}» en la carpeta de destino. ¿Quieres reemplazarlo?} other {Los siguientes # archivos o carpetas ya existen en la carpeta de destino. ¿Quieres reemplazarlos?}}',
	'fileExplorer.root.unresolved':
		'No se puede resolver la carpeta del espacio de trabajo ({reason})',
	'fileExplorer.running.download': 'Descargar {name}',
	'fileExplorer.section.folders': 'Carpetas',
	'fileExplorer.section.label': 'Sección del Explorador: {name}',
	'fileExplorer.tree.label': 'Explorador de archivos',
	'fileExplorer.undo.copy':
		'{shape, select, one {Copiar {name}} folders {Copiar {count} carpetas} files {Copiar {count} archivos} other {Copiar {count} archivos y carpetas}}',
	'fileExplorer.undo.create': 'Crear {name}',
	'fileExplorer.undo.delete': '{count, plural, =1 {Eliminar {name}} other {Eliminar # archivos}}',
	'fileExplorer.undo.failed': 'No se puede deshacer «{label}» ({reason})',
	'fileExplorer.undo.import': '{count, plural, =1 {Importar {name}} other {Importar # recursos}}',
	'fileExplorer.undo.move': '{count, plural, =1 {Mover {name}} other {Mover # archivos}}',
	'fileExplorer.undo.moveItems':
		'{shape, select, one {Mover {name}} folders {Mover {count} carpetas} files {Mover {count} archivos} other {Mover {count} archivos y carpetas}}',
	'fileExplorer.undo.no': 'No',
	'fileExplorer.undo.paste': '{count, plural, =1 {Pegar {name}} other {Pegar # archivos}}',
	'fileExplorer.undo.question': '¿Quieres deshacer «{label}»?',
	'fileExplorer.undo.rename': 'Cambiar el nombre de {from} a {to}',
	'fileExplorer.undo.yes': 'Sí',
} as const satisfies Readonly<Partial<Record<FileExplorerMessageId, string>>>;
