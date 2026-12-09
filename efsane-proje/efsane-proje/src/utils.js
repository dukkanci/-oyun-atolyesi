// Oyun Atölyesi — Pure utility functions (testable in Node.js and browser)

/**
 * Escapes HTML special characters to prevent XSS
 * @param {string|null|undefined} text - Text to escape
 * @returns {string} Escaped text
 */
function escapeHtml(text) {
  if (text == null) return '';
  return String(text)
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"')
    .replace(/'/g, '&#039;');
}

/**
 * Generates a consistent user ID from username
 * @param {string} username - Username to hash
 * @returns {string} Generated user ID (e.g., "user_abc123")
 */
function generateUserId(username) {
  // Simple hash to generate consistent user ID from username
  let hash = 0;
  for (let i = 0; i < username.length; i++) {
    hash = ((hash << 5) - hash) + username.charCodeAt(i);
    hash = hash & hash;
  }
  return "user_" + Math.abs(hash).toString(36);
}

/**
 * Formats a timestamp as a relative time string in Turkish
 * @param {number|Date|Object|null} ts - Timestamp in milliseconds, Date, or Firestore Timestamp-like object
 * @returns {string} Relative time string in Turkish (e.g., "az önce", "5 dk önce")
 */
function ago(ts) {
  function toMillis(ts) {
    if (!ts) return null;
    if (typeof ts === 'number') return ts;
    if (ts && typeof ts.toMillis === 'function') return ts.toMillis(); // Firestore Timestamp
    if (ts && typeof ts.seconds === 'number') return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1e6); // Firestore protobuf format
    return null;
  }

  const ms = toMillis(ts);
  if (ms === null || isNaN(ms)) return "bilinmiyor";
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "az önce";
  if (s < 3600) return Math.floor(s / 60) + " dk önce";
  if (s < 86400) return Math.floor(s / 3600) + " sa önce";
  if (s < 172800) return "dün";
  const d = new Date(ms);
  return isNaN(d.getTime()) ? "bilinmiyor" : d.toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}

/**
 * Picks a rotating avatar for a user based on time slot and user identity
 * @param {string} id - User ID
 * @param {Object} AVATARS - Avatar definitions
 * @param {Array} colorOrder - Order of user colors
 * @param {number} ROT_MS - Rotation interval in milliseconds
 * @returns {Object} Selected avatar object
 */
function rotPick(id, AVATARS, colorOrder, ROT_MS = 2.5 * 3600 * 1000) {
  const rotSlot = () => Math.floor(Date.now() / ROT_MS);
  const keys = Object.keys(AVATARS), n = keys.length;
  let i = (colorOrder || []).indexOf(id);
  if (i < 0) i = [...id].reduce((s, c) => s + c.charCodeAt(0), 0);
  return AVATARS[keys[(rotSlot() * 3 + i * 5 + Math.floor(i / 2)) % n]];
}

/**
 * Converts snake_case keys to camelCase recursively
 * @param {Object} obj - Object to convert
 * @returns {Object} Object with camelCase keys
 */
function toCamelCase(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  var result = {};
  for (var k in obj) {
    if (!obj.hasOwnProperty(k)) continue;
    var camelKey = k.replace(/_([a-z])/g, function(_, letter) { return letter.toUpperCase(); });
    var val = obj[k];
    result[camelKey] = (val && typeof val === 'object' && !Array.isArray(val)) ? toCamelCase(val) : val;
  }
  return result;
}

/**
 * Converts Firestore Timestamp or similar to milliseconds
 * @param {number|Object|null} ts - Timestamp
 * @returns {number|null} Milliseconds or null
 */
function toMillis(ts) {
  if (!ts) return null;
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts.toMillis === 'function') return ts.toMillis(); // Firestore Timestamp
  if (ts && typeof ts.seconds === 'number') return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1e6); // Firestore protobuf format
  return null;
}

// Export for Node.js (testing) and browser (global)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    escapeHtml,
    generateUserId,
    ago,
    rotPick,
    toCamelCase,
    toMillis
  };
} else if (typeof window !== 'undefined') {
  // Browser: attach to window for global access
  window.OyunAtolyeUtils = {
    escapeHtml,
    generateUserId,
    ago,
    rotPick,
    toCamelCase,
    toMillis
  };

  // Global Escape key handler to close all modals
  // This ensures Escape key works even when modals are shown via different mechanisms
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
      // Find all open modals and close them
      document.querySelectorAll('dialog.modal-overlay[open], dialog.modal-overlay:not([hidden]), .modal-overlay[open], .modal-overlay:not([hidden])').forEach(function(modal) {
        if (modal.close && typeof modal.close === 'function') {
          modal.close();
        } else {
          modal.setAttribute('hidden', '');
          modal.removeAttribute('open');
        }
      });
      // Also close any elements with class 'modal' that are visible
      document.querySelectorAll('.modal[style*="display: block"], .modal:not([hidden])').forEach(function(modal) {
        modal.setAttribute('hidden', '');
      });
    }
  });
}