import type { FileSearchMessageId } from '../en-US';

export const esESFileSearchMessages = {
	'fileSearch.actions.addCursors': 'Añadir cursores en los resultados de búsqueda',
	'fileSearch.actions.copy': 'Copiar',
	'fileSearch.actions.copyAll': 'Copiar todo',
	'fileSearch.actions.copyPath': 'Copiar ruta de acceso',
	'fileSearch.actions.dismiss': 'Descartar',
	'fileSearch.actions.excludeFileType': 'Excluir tipo de archivo de la búsqueda',
	'fileSearch.actions.excludeFolder': 'Excluir carpeta de la búsqueda',
	'fileSearch.actions.expandRecursively': 'Expandir de forma recursiva',
	'fileSearch.actions.findInFiles': 'Buscar en archivos',
	'fileSearch.actions.focusNextResult': 'Centrarse en el siguiente resultado de búsqueda',
	'fileSearch.actions.focusPreviousResult': 'Centrarse en el resultado de búsqueda anterior',
	'fileSearch.actions.goToFile': 'Ir al archivo…',
	'fileSearch.actions.includeFileType': 'Incluir tipo de archivo de la búsqueda',
	'fileSearch.actions.replaceInFiles': 'Reemplazar en archivos',
	'fileSearch.actions.restrictToFolder': 'Restringir la búsqueda a la carpeta',
	'fileSearch.actions.revealInExplorer': 'Mostrar en la vista del Explorador',
	'fileSearch.editor.category': 'Editor de búsqueda',
	'fileSearch.editor.contextLines': 'Líneas de contexto',
	'fileSearch.editor.copyToEditor': 'Copiar los resultados de búsqueda actuales en un editor',
	'fileSearch.editor.decreaseContextLines': 'Disminuir líneas de contexto',
	'fileSearch.editor.deleteFileResults': 'Eliminar resultados del archivo',
	'fileSearch.editor.focusExcludes': 'Centrarse en Archivos para excluir del editor de búsqueda',
	'fileSearch.editor.focusIncludes': 'Centrarse en Archivos para incluir del editor de búsqueda',
	'fileSearch.editor.focusInput': 'Centrarse en la entrada del editor de búsqueda',
	'fileSearch.editor.increaseContextLines': 'Aumentar líneas de contexto',
	'fileSearch.editor.match': '{match} coincide en {line} en el archivo {file}',
	'fileSearch.editor.new': 'Nuevo editor de búsqueda',
	'fileSearch.editor.noResults': 'No hay resultados',
	'fileSearch.editor.open': 'Abrir editor de búsqueda',
	'fileSearch.editor.openInEditor': 'Abrir en el editor',
	'fileSearch.editor.openNew': 'Abrir nuevo editor de búsqueda',
	'fileSearch.editor.openResults': 'Abrir resultados en el editor',
	'fileSearch.editor.openToSide': 'Abrir nuevo editor de búsqueda en el lateral',
	'fileSearch.editor.run': 'Ejecutar búsqueda',
	'fileSearch.editor.searchAgain': 'Volver a buscar',
	'fileSearch.editor.selectAllMatches': 'Seleccionar todas las coincidencias',
	'fileSearch.editor.summary':
		'{results, plural, one {# resultado} other {# resultados}} - {files, plural, one {# archivo} other {# archivos}}',
	'fileSearch.editor.title': 'Buscar: {name}',
	'fileSearch.editor.toggleCaseSensitive': 'Alternar Coincidir mayúsculas y minúsculas',
	'fileSearch.editor.toggleContextLines': 'Alternar líneas de contexto',
	'fileSearch.editor.toggleRegex': 'Alternar Usar expresión regular',
	'fileSearch.editor.toggleWholeWord': 'Alternar Solo palabras completas',
	'fileSearch.editor.untitled': 'Buscar',
	'fileSearch.quickOpen.fileResults': 'resultados de archivos',
	'fileSearch.quickOpen.fileResultsTruncated':
		'resultados de archivos (no se buscó en algunos archivos)',
	'fileSearch.quickOpen.goToFile': 'Ir al archivo',
	'fileSearch.quickOpen.goToLine': 'Ir a línea/columna',
	'fileSearch.quickOpen.goToLineWithoutEditor':
		'Abre primero un editor de texto para ir a una línea.',
	'fileSearch.quickOpen.goToOffset': 'Ir al desplazamiento',
	'fileSearch.quickOpen.helpPlaceholder':
		'Escribe ? para obtener ayuda sobre las acciones que puedes realizar desde aquí.',
	'fileSearch.quickOpen.helpRow': '{prefix}, {description}',
	'fileSearch.quickOpen.invalidLink': 'Vínculo no válido',
	'fileSearch.quickOpen.invalidLinkDescription':
		'Escribe un vínculo válido para abrirlo desde Apertura rápida.',
	'fileSearch.quickOpen.linkNotOpened':
		'No se pudo abrir el vínculo. Puede que no sea compatible o que se haya cancelado su apertura.',
	'fileSearch.quickOpen.noResults': 'No hay resultados coincidentes',
	'fileSearch.quickOpen.noResultsTruncated':
		'No hay resultados coincidentes (no se buscó en algunos archivos)',
	'fileSearch.quickOpen.openLink': 'Abrir vínculo',
	'fileSearch.quickOpen.placeholder': 'Buscar archivos por nombre (añade : para ir a una línea)',
	'fileSearch.quickOpen.recentlyOpened': 'abiertos recientemente',
	'fileSearch.quickOpen.removeFromHistory': 'Quitar de Abiertos recientemente',
	'fileSearch.quickOpen.searchActions': 'Buscar acciones',
	'fileSearch.quickOpen.searchFailed': 'No se pudo buscar en los archivos',
	'fileSearch.quickOpen.searchText': 'Buscar texto',
	'fileSearch.quickSearch.enterTerm': 'Escribe un término para buscarlo en tus archivos.',
	'fileSearch.quickSearch.match': 'Coincidencia en la ubicación {line}:{column} - {text}',
	'fileSearch.quickSearch.more': 'Más',
	'fileSearch.quickSearch.moreFiles': 'Ver más archivos',
	'fileSearch.quickSearch.openFile': 'Abrir archivo',
	'fileSearch.quickSearch.openInSearchView': 'Abrir en la vista Buscar',
	'fileSearch.quickSearch.placeholder': 'Busca texto en los archivos de tu espacio de trabajo.',
	'fileSearch.undo.allFiles': 'Deshacer en {count} archivos',
	'fileSearch.undo.changed':
		'No se pudo deshacer «{label}» en todos los archivos porque se hicieron cambios en {names}',
	'fileSearch.undo.failed': 'No se pudo deshacer «{label}».',
	'fileSearch.undo.label': 'Edición del espacio de trabajo',
	'fileSearch.undo.question': '¿Quieres deshacer «{label}» en todos los archivos?',
	'fileSearch.undo.shortcut': 'Deshacer',
	'fileSearch.undo.thisFile': 'Deshacer en este archivo',
	'fileSearch.unsavedEntry': '{name}, cambios sin guardar',
	'fileSearch.view.asList': 'Ver como lista',
	'fileSearch.view.asTree': 'Ver como árbol',
	'fileSearch.view.cancel': 'Cancelar búsqueda',
	'fileSearch.view.cancelled':
		'La búsqueda se canceló antes de encontrar resultados - <again>Volver a buscar</again>',
	'fileSearch.view.clear': 'Borrar resultados de la búsqueda',
	'fileSearch.view.clearedInput': 'Entrada borrada',
	'fileSearch.view.collapseAll': 'Contraer todo',
	'fileSearch.view.emptySearch': 'Búsqueda vacía',
	'fileSearch.view.excludes': 'archivos para excluir',
	'fileSearch.view.excludesPlaceholder': 'p. ej., *.ts, src/**/exclude',
	'fileSearch.view.expandAll': 'Expandir todo',
	'fileSearch.view.fileMatches':
		'{count, plural, one {Se encontró # coincidencia} other {Se encontraron # coincidencias}}',
	'fileSearch.view.fileRow':
		'{count} coincidencias en el archivo {name} de la carpeta {folder}, resultado de búsqueda',
	'fileSearch.view.folderNotFound': 'No se encontró la ruta de búsqueda: {path}',
	'fileSearch.view.folderRow':
		'{count} coincidencias en la raíz de la carpeta {name}, resultado de búsqueda',
	'fileSearch.view.historyHint': '{placeholder} (⇅ para el historial)',
	'fileSearch.view.includes': 'archivos para incluir',
	'fileSearch.view.includesPlaceholder': 'p. ej., *.ts, src/**/include',
	'fileSearch.view.limitHit':
		'El conjunto de resultados solo contiene un subconjunto de todas las coincidencias. Concreta más la búsqueda para acotar los resultados.',
	'fileSearch.view.matchCase': 'Coincidir mayúsculas y minúsculas',
	'fileSearch.view.matchRow': '«{text}» en la columna {column}: se encontró {match}',
	'fileSearch.view.matchWholeWord': 'Solo palabras completas',
	'fileSearch.view.moreLines': '+ {count} líneas más',
	'fileSearch.view.noOpenEditorResults':
		'No se encontraron resultados en los editores abiertos. Revisa las exclusiones configuradas y comprueba tus archivos gitignore',
	'fileSearch.view.noOpenEditorResultsExcludes':
		'No se encontraron resultados en los editores abiertos excluyendo «{excludes}» - <again>Volver a buscar en todos los archivos</again>',
	'fileSearch.view.noOpenEditorResultsIncludes':
		'No se encontraron resultados en los editores abiertos que coinciden con «{includes}» - <again>Volver a buscar en todos los archivos</again>',
	'fileSearch.view.noOpenEditorResultsIncludesExcludes':
		'No se encontraron resultados en los editores abiertos que coinciden con «{includes}» excluyendo «{excludes}» - <again>Volver a buscar en todos los archivos</again>',
	'fileSearch.view.noResults':
		'No se encontraron resultados. Revisa las exclusiones configuradas y comprueba tus archivos gitignore',
	'fileSearch.view.noResultsExcludes':
		'No se encontraron resultados excluyendo «{excludes}» - <again>Volver a buscar en todos los archivos</again>',
	'fileSearch.view.noResultsIncludes':
		'No se encontraron resultados en «{includes}» - <again>Volver a buscar en todos los archivos</again>',
	'fileSearch.view.noResultsIncludesExcludes':
		'No se encontraron resultados en «{includes}» excluyendo «{excludes}» - <again>Volver a buscar en todos los archivos</again>',
	'fileSearch.view.omittedLongLines':
		'{count, plural, one {# línea coincidente era demasiado larga para mostrarla y se ha omitido.} other {# líneas coincidentes eran demasiado largas para mostrarlas y se han omitido.}}',
	'fileSearch.view.onlyChangedFiles':
		'Buscar solo en archivos modificados (Control de código fuente)',
	'fileSearch.view.onlyOpenEditors': 'Buscar solo en editores abiertos',
	'fileSearch.view.otherFiles': 'Otros archivos',
	'fileSearch.view.otherFilesRow':
		'{count} coincidencias fuera de las carpetas buscadas, resultado de búsqueda',
	'fileSearch.view.preserveCase': 'Conservar mayúsculas y minúsculas',
	'fileSearch.view.progress': 'Buscando',
	'fileSearch.view.questionCancel': 'Cancelar',
	'fileSearch.view.refresh': 'Actualizar',
	'fileSearch.view.regexParseError': 'Error de análisis de la expresión regular',
	'fileSearch.view.regexParseErrorDetail': 'Error de análisis de la expresión regular: {detail}',
	'fileSearch.view.replace': 'Reemplazar',
	'fileSearch.view.replaceAll': 'Reemplazar todo',
	'fileSearch.view.replaceAllDisabled': 'Reemplazar todo (envía la búsqueda para habilitarlo)',
	'fileSearch.view.replaceAllQuestion':
		'¿Reemplazar {occurrences, plural, one {# repetición} other {# repeticiones}} en {files, plural, one {# archivo} other {# archivos}}?',
	'fileSearch.view.replaceAllQuestionWith':
		'¿Reemplazar {occurrences, plural, one {# repetición} other {# repeticiones}} en {files, plural, one {# archivo} other {# archivos}} por «{replacement}»?',
	'fileSearch.view.replaceChanged':
		'Algunos archivos cambiaron después de la búsqueda y no se reemplazaron: {names}',
	'fileSearch.view.replaceFailed': 'No se pudo reemplazar en {names}.',
	'fileSearch.view.replacePreviewTitle': '{name} ↔ {name} (vista previa de reemplazo)',
	'fileSearch.view.replaceRow':
		'«{text}» en la columna {column}: reemplazar {match} por {replacement}',
	'fileSearch.view.replaced':
		'Se {occurrences, plural, one {reemplazó # repetición} other {reemplazaron # repeticiones}} en {files, plural, one {# archivo} other {# archivos}}.',
	'fileSearch.view.replacedWith':
		'Se {occurrences, plural, one {reemplazó # repetición} other {reemplazaron # repeticiones}} en {files, plural, one {# archivo} other {# archivos}} por «{replacement}».',
	'fileSearch.view.resultCount':
		'{results, plural, one {# resultado} other {# resultados}} en {files, plural, one {# archivo} other {# archivos}}',
	'fileSearch.view.resultCountExcludesDisabled':
		'{count} - la configuración de exclusión y los archivos de omisión están deshabilitados (<enable>habilitar</enable>)',
	'fileSearch.view.resultCountOnlyOpenEditors':
		'{count} - buscando solo en archivos abiertos (<disable>deshabilitar</disable>)',
	'fileSearch.view.searchFailed': 'No se pudo buscar en los archivos.',
	'fileSearch.view.searchInWorkspace': 'Buscar en todo el espacio de trabajo',
	'fileSearch.view.searchInput': 'Buscar',
	'fileSearch.view.searchReturned': 'La búsqueda devolvió {results} resultados en {files} archivos',
	'fileSearch.view.searchUnavailable':
		'La búsqueda no está disponible: la herramienta de búsqueda incluida con Orchbee falta o está dañada en esta máquina.',
	'fileSearch.view.symlinkLoops':
		'No se siguieron los enlaces simbólicos de «{folder}» porque forman demasiados bucles, así que puede que los resultados estén incompletos. Para evitarlo, excluye las carpetas que contienen los bucles.',
	'fileSearch.view.title': 'Buscar',
	'fileSearch.view.toggleDetails': 'Alternar detalles de la búsqueda',
	'fileSearch.view.toggleReplace': 'Alternar Reemplazar',
	'fileSearch.view.treeLabel': '{count} - Buscar: {pattern}',
	'fileSearch.view.useExcludeSettings': 'Usar configuración de exclusión y archivos de omisión',
	'fileSearch.view.useRegex': 'Usar expresión regular',
} as const satisfies Readonly<Partial<Record<FileSearchMessageId, string>>>;
