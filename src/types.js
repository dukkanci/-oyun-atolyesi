// Oyun Atölyesi — Type definitions (JSDoc) for IDE support and maintainability
// This file provides type definitions without runtime code.

/**
 * @typedef {Object} UserProfile
 * @property {string} name - Display name
 * @property {string} [avatarUrl] - Custom avatar URL
 */

/**
 * @typedef {Object} NoteReply
 * @property {string} a - Author ID
 * @property {string} t - Reply text
 * @property {number} at - Timestamp
 * @property {boolean} [ed] - Whether reply was edited
 */

/**
 * @typedef {Object} NoteVote
 * @property {string} v - Vote value ("yes" | "no")
 * @property {number} at - Timestamp
 */

/**
 * @typedef {Object} NoteReactionVote
 * @property {Object.<string, NoteVote>} [uid] - Votes by user ID
 */

/**
 * @typedef {Object} NoteWorking
 * @property {number} at - Timestamp when user started working
 */

/**
 * @typedef {Object} Note
 * @property {string} id - Document ID
 * @property {string} title - Note title
 * @property {string} body - Note body (TipTap JSON or HTML)
 * @property {string} kind - Note kind ("fikir" | "mekanik" | "hikaye" | "sanat" | "gorev" | "hata" | "videolar")
 * @property {string} status - Note status ("acik" | "suruyor" | "bitti")
 * @property {string} author - Author user ID
 * @property {number} createdAt - Creation timestamp
 * @property {number} updatedAt - Last update timestamp
 * @property {string} updatedBy - Last updater user ID
 * @property {NoteReply[]} [replies] - Replies to this note
 * @property {string[]} [images] - Image asset IDs
 * @property {string[]} [videos] - Video asset IDs
 * @property {number} [doneAt] - Completion timestamp
 * @property {Object.<string, NoteVote>} [votes] - Votes on the note
 * @property {NoteReactionVote} [rvotes] - Votes on replies
 * @property {Object.<string, NoteWorking>} [working] - Users currently working on this note
 * @property {Object.<string, {by: string, at: number}>} [starred] - Starred by user
 */

/**
 * @typedef {Object} ChatMessage
 * @property {string} id - Document ID
 * @property {string} a - Author user ID
 * @property {string} t - Message text
 * @property {number} at - Timestamp
 * @property {string[]} [imgs] - Image asset IDs
 * @property {Array<{id: string, name: string, type: string, size: number}>} [files] - Attached files
 * @property {string} [re] - Replied message ID
 * @property {number} [editedAt] - Edit timestamp
 * @property {Object} [voice] - Voice message info
 * @property {string} [sticker] - Sticker key
 * @property {Object} [cst] - Custom sticker info
 * @property {Object} [poll] - Poll data
 * @property {Object.<string, number>} [pv] - Poll votes by user
 */

/**
 * @typedef {Object} Sticker
 * @property {string} a - Author user ID
 * @property {string} img - Sticker image URL
 * @property {string} label - Sticker label
 * @property {number} at - Timestamp
 */

/**
 * @typedef {Object} Update
 * @property {string} id - Document ID
 * @property {string} a - Author user ID
 * @property {number} at - Timestamp
 * @property {string} ver - Version string
 * @property {string} type - Update type ("ozellik" | "duzeltme" | "icerik" | "denge" | "gorsel" | "diger")
 * @property {string} title - Update title
 * @property {string} body - Update body
 * @property {number} [pct] - Progress percentage
 * @property {boolean} [ed] - Whether edited
 */

/**
 * @typedef {Object} Build
 * @property {string} id - Document ID
 * @property {string} a - Author user ID
 * @property {number} at - Timestamp
 * @property {string} ver - Version string
 * @property {string} note - Build note
 * @property {Array<{id: string, name: string, type: string, size: number}>} files - Build files
 * @property {string} [link] - External link
 */

/**
 * @typedef {Object} TeamSettings
 * @property {string} game - Game name
 * @property {string} passHash - Password hash
 * @property {string} createdBy - Creator user ID
 * @property {number} createdAt - Creation timestamp
 * @property {Object.<string, string>} avatars - User avatar mappings
 * @property {Object} progress - Game progress info
 * @property {Object} claude - Claude AI settings
 * @property {boolean} [isAdmin] - Whether current user is admin
 * @property {string} [adminUserId] - Admin user ID
 * @property {boolean} [collabEnabled] - Whether collaborative editing is enabled
 * @property {Object.<string, number>} [migrations] - Migration timestamps
 */

/**
 * @typedef {Object} Workshop
 * @property {string} id - Workshop ID
 * @property {string} game - Workshop name
 * @property {string} createdBy - Creator user ID
 * @property {number} createdAt - Creation timestamp
 * @property {number} updatedAt - Last update timestamp
 * @property {string} updatedBy - Last updater user ID
 * @property {Object.<string, {joinedAt: number, lastSeen: number}>} members - Workshop members
 * @property {number} memberCount - Number of members
 * @property {number} maxMembers - Maximum members allowed
 * @property {boolean} isDeleted - Whether workshop is deleted
 */

/**
 * @typedef {Object} GlobalState
 * @property {Object} db - Database instance
 * @property {Object} user - User auth instance
 * @property {string} meId - Current user ID
 * @property {boolean} canWrite - Whether user can write
 * @property {TeamSettings} settings - Team settings
 * @property {Note[]} notes - Notes array
 * @property {Object.<string, UserProfile>} profiles - User profiles
 * @property {Object} f - Filter state
 * @property {string} newKind - New note kind
 * @property {string} view - Current view
 * @property {string|null} openId - Open note ID
 * @property {Function|null} notesUnsub - Notes unsubscribe function
 * @property {number} prevSeen - Previous seen timestamp
 * @property {boolean} offline - Offline status
 * @property {string|null} currentWorkshop - Current workshop ID
 * @property {Workshop[]} workshops - Workshop list
 * @property {Function|null} lobbyUnsub - Lobby unsubscribe function
 * @property {boolean} welcomeShown - Whether welcome screen shown
 * @property {Object|null} yjsClient - Yjs client instance
 * @property {Object|null} yjsStore - Yjs store instance
 * @property {Map} simpleEditors - Simple editor instances
 * @property {boolean} collabEnabled - Whether collab mode enabled
 * @property {number} liveSince - Live since timestamp
 * @property {Object} lastSeenOnline - Last seen online timestamps
 * @property {Object} seenBy - Chat seen by timestamps
 * @property {Sticker[]} stickers - Sticker list
 * @property {Update[]} updates - Updates list
 * @property {Build[]} builds - Builds list
 * @property {Object} chat - Chat messages
 * @property {Set} chatIds - Chat message IDs
 * @property {Function|null} chatUnsub - Chat unsubscribe
 * @property {Function|null} updUnsub - Updates unsubscribe
 * @property {Function|null} buildUnsub - Builds unsubscribe
 * @property {Function|null} lsUnsub - Last seen unsubscribe
 * @property {Function|null} seenUnsub - Chat seen unsubscribe
 * @property {Function|null} stkUnsub - Stickers unsubscribe
 * @property {Function|null} pingUnsub - Pings unsubscribe
 * @property {Function|null} jobsUnsub - Jobs unsubscribe
 * @property {Object} globalWorkshopsUnsub - Global workshops unsubscribe
 */

/**
 * @typedef {Object} FirestoreTimestamp
 * @property {Function} toMillis - Convert to milliseconds
 */

/**
 * @typedef {Object} FirestoreProtobufTimestamp
 * @property {number} seconds - Seconds since epoch
 * @property {number} nanoseconds - Nanoseconds
 */

/**
 * @typedef {Function} UnsubscribeFunction
 * @returns {void}
 */

/**
 * @typedef {Object} AvatarDefinition
 * @property {string} label - Avatar label
 * @property {string} src - Avatar SVG data URI
 */

/**
 * @typedef {Object} UploadResult
 * @property {string[]} images - Uploaded image asset IDs
 * @property {string[]} videos - Uploaded video asset IDs
 * @property {string[]} files - Uploaded file asset IDs
 */

/**
 * @typedef {Object} ToastOptions
 * @property {boolean} [persistent] - Whether toast persists
 */

/**
 * @typedef {Object} EventData
 * @property {string} a - Author ID
 * @property {number} at - Timestamp
 * @property {string} [note] - Note ID
 * @property {string} [title] - Note title
 * @property {string} [what] - Event description
 */

/**
 * @typedef {Object} Notification
 * @property {string} id - Notification ID
 * @property {string} a - Actor ID
 * @property {number} at - Timestamp
 * @property {string} t - Notification text
 * @property {string} [note] - Related note ID
 */

/**
 * @typedef {Object} Ping
 * @property {string} from - Sender ID
 * @property {number} at - Timestamp
 * @property {string} note - Note ID
 * @property {string} title - Note title
 * @property {number} [seenAt] - Seen timestamp
 */

/**
 * @typedef {Object} Job
 * @property {string} id - Job ID
 * @property {string} a - Author ID
 * @property {string} t - Job text
 * @property {number} at - Timestamp
 * @property {string} status - Job status ("bekliyor" | "calisiyor" | "soru" | "bitti" | "iptal")
 * @property {string} [answer] - Job answer
 */

// Export types for JSDoc (no runtime code)
/** @type {GlobalState} */
const S = {};

// Re-export types for documentation
/** @type {Object.<string, AvatarDefinition>} */
const AVATARS = {};

/** @type {Object.<string, string>} */
const AV_ALIAS = {};

/** @type {string[]} */
const KINDS = [];

/** @type {Object.<string, string>} */
const KIND = {};

/** @type {Object.<string, string>} */
const KICON = {};

/** @type {string[]} */
const STATUS = [];

/** @type {Object.<string, string>} */
const STATUS_N = {};