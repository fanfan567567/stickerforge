export const IPC_CHANNELS = {
  // App
  APP_INFO: 'app:info',

  // Stickers
  STICKERS_LIST: 'stickers:list',
  STICKERS_GET: 'stickers:get',
  STICKERS_UPDATE: 'stickers:update',
  STICKERS_DELETE: 'stickers:delete',
  STICKERS_SEARCH: 'stickers:search',

  // Collections
  COLLECTIONS_LIST: 'collections:list',
  COLLECTIONS_TREE: 'collections:tree',
  COLLECTIONS_CREATE: 'collections:create',
  COLLECTIONS_UPDATE: 'collections:update',
  COLLECTIONS_DELETE: 'collections:delete',
  COLLECTIONS_ADD_STICKERS: 'collections:add-stickers',
  COLLECTIONS_REMOVE_STICKERS: 'collections:remove-stickers',

  // Tags
  TAGS_LIST: 'tags:list',
  TAGS_CREATE: 'tags:create',
  TAGS_DELETE: 'tags:delete',
  TAGS_SET_FOR_STICKER: 'tags:set-for-sticker',

  // Conversion
  CONVERSION_START: 'conversion:start',
  CONVERSION_CANCEL: 'conversion:cancel',
  CONVERSION_HISTORY: 'conversion:history',
  CONVERSION_PROGRESS: 'conversion:progress',

  // Import/Export
  IMPORT_START: 'import:start',
  IMPORT_PROGRESS: 'import:progress',
  EXPORT_START: 'export:start',

  // File System
  FILE_DIALOG_OPEN: 'file:dialog-open',
  FILE_DIALOG_FOLDER: 'file:dialog-folder',
  FILE_GET_THUMBNAIL: 'file:get-thumbnail',

  // Settings
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',
} as const;
