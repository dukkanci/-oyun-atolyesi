// tiptap-editor.js — Basit contenteditable editör (TipTap olmadan, yjs ile uyumlu)

/* global Y, YjsClient, YjsStore */

class SimpleEditor {
  constructor(noteId, yjsClient, yjsStore, mountEl, placeholder) {
    this.noteId = noteId;
    this.yjsClient = yjsClient;
    this.yjsStore = yjsStore;
    this.mountEl = mountEl;
    this.placeholder = placeholder;

    // Get or create the Y.XmlFragment for this note's body
    const notesMap = yjsStore.getNotesMap();
    const noteYMap = notesMap.get(noteId);
    if (noteYMap) {
      let yBody = noteYMap.get('body');
      if (!yBody || !(yBody.constructor.name === 'XmlFragment')) {
        yBody = new Y.XmlFragment();
        noteYMap.set('body', yBody);
      }
      this.yXmlFragment = yBody;
    } else {
      this.yXmlFragment = new Y.XmlFragment();
    }

    this.editor = null;
    this.toolbarEl = null;
    this.onChangeCallbacks = [];
    this._isComposing = false;
    this._lastContent = '';
  }

  _createEditor() {
    // Create contenteditable div
    this.editor = document.createElement('div');
    this.editor.className = 'simple-editor';
    this.editor.setAttribute('contenteditable', 'true');
    this.editor.setAttribute('data-placeholder', this.placeholder);
    this.editor.style.minHeight = '120px';
    this.editor.style.padding = '12px';
    this.editor.style.border = '1.5px solid var(--line)';
    this.editor.style.borderRadius = '8px';
    this.editor.style.background = 'var(--paper)';
    this.editor.style.color = 'var(--ink)';
    this.editor.style.fontSize = '16px';
    this.editor.style.lineHeight = '1.6';
    this.editor.style.outline = 'none';
    this.editor.style.transition = 'border-color 0.15s, box-shadow 0.15s';

    // Focus styling
    this.editor.addEventListener('focus', () => {
      this.editor.style.borderColor = 'var(--teal)';
      this.editor.style.boxShadow = '0 0 0 3px color-mix(in srgb, var(--teal) 20%, transparent)';
    });

    this.editor.addEventListener('blur', () => {
      this.editor.style.borderColor = 'var(--line)';
      this.editor.style.boxShadow = 'none';
    });

    // Placeholder handling
    this.editor.addEventListener('input', () => this._updatePlaceholder());
    this._updatePlaceholder();

    // Composition events for IME support
    this.editor.addEventListener('compositionstart', () => { this._isComposing = true; });
    this.editor.addEventListener('compositionend', (e) => {
      this._isComposing = false;
      this._onContentChange(e);
    });

    // Content change handler
    this.editor.addEventListener('input', (e) => {
      if (!this._isComposing) {
        this._onContentChange(e);
      }
    });

    // Keyboard shortcuts
    this.editor.addEventListener('keydown', (e) => this._handleKeydown(e));

    // Paste handling - strip formatting
    this.editor.addEventListener('paste', (e) => {
      e.preventDefault();
      const text = e.clipboardData.getData('text/plain');
      document.execCommand('insertText', false, text);
    });

    // Create toolbar
    this._createToolbar();

    // Mount editor
    if (this.mountEl.parentNode) {
      this.mountEl.parentNode.replaceChild(this.editor, this.mountEl);
    }
    if (this.toolbarEl && this.mountEl.parentNode) {
      this.mountEl.parentNode.insertBefore(this.toolbarEl, this.editor);
    }

    // Set initial content from yXmlFragment
    this._loadFromYjs();
  }

  _updatePlaceholder() {
    const hasContent = this.editor.textContent.trim().length > 0;
    this.editor.style.setProperty('--placeholder-opacity', hasContent ? '0' : '1');
  }

  _onContentChange(e) {
    const html = this.editor.innerHTML;
    if (html === this._lastContent) return;
    this._lastContent = html;

    // Convert HTML to Y.XmlFragment
    try {
      const yFragment = this._htmlToYXmlFragment(html);
      // Replace the yXmlFragment content
      this.yXmlFragment.delete(0, this.yXmlFragment.length);
      this.yXmlFragment.insert(0, yFragment);
    } catch (err) {
      console.warn('HTML to Y.XmlFragment conversion failed:', err);
    }

    // Notify change callbacks
    this.onChangeCallbacks.forEach(cb => {
      try {
        cb(this.getContent());
      } catch (err) {
        console.warn('onChange callback error:', err);
      }
    });
  }

  _loadFromYjs() {
    // Load content from Y.XmlFragment
    try {
      const html = this._yXmlFragmentToHtml(this.yXmlFragment);
      this.editor.innerHTML = html;
      this._lastContent = html;
      this._updatePlaceholder();
    } catch (err) {
      console.warn('Y.XmlFragment to HTML conversion failed:', err);
    }
  }

  _htmlToYXmlFragment(html) {
    // Simple HTML to Y.XmlFragment converter
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;
    return this._nodeToYXmlFragment(tempDiv);
  }

  _nodeToYXmlFragment(node) {
    const yFragment = new Y.XmlFragment();
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const yText = new Y.XmlText();
        yText.insert(0, child.textContent);
        yFragment.push([yText]);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const yElement = new Y.XmlElement(child.tagName.toLowerCase());
        // Copy attributes
        for (const attr of child.attributes) {
          yElement.setAttribute(attr.name, attr.value);
        }
        // Process children
        for (const child of child.childNodes) {
          if (child.nodeType === Node.TEXT_NODE) {
            const yText = new Y.XmlText();
            yText.insert(0, child.textContent);
            yElement.insert(0, [yText]);
          } else if (child.nodeType === Node.ELEMENT_NODE) {
            const childYElement = this._nodeToYXmlFragment(child).toArray()[0];
            if (childYElement) yElement.insert(yElement.length, [childYElement]);
          }
        }
        yFragment.push([yElement]);
      }
    }
    return yFragment;
  }

  _yXmlFragmentToHtml(yFragment) {
    // Convert Y.XmlFragment to HTML
    let html = '';
    for (const item of yFragment.toArray()) {
      html += this._yXmlElementToHtml(item);
    }
    return html;
  }

  _yXmlElementToHtml(item) {
    if (item.constructor.name === 'XmlText') {
      return this._escapeHtml(item.toString());
    } else if (item.constructor.name === 'XmlElement') {
      const tagName = item.nodeName;
      let attrs = '';
      const attrsMap = item.attributes;
      if (attrsMap) {
        for (const [key, value] of attrsMap) {
          attrs += ` ${key}="${this._escapeHtml(value)}"`;
        }
      }
      let innerHTML = '';
      for (const child of item.toArray()) {
        innerHTML += this._yXmlElementToHtml(child);
      }
      return `<${tagName}${attrs}>${innerHTML}</${tagName}>`;
    }
    return '';
  }

  _escapeHtml(text) {
    if (!text) return '';
    return text
      .replace(/&/g, '&')
      .replace(/</g, '<')
      .replace(/>/g, '>')
      .replace(/"/g, '"')
      .replace(/'/g, '&#039;');
  }

  _handleKeydown(e) {
    // Bold: Ctrl+B
    if (e.ctrlKey && e.key === 'b') {
      e.preventDefault();
      document.execCommand('bold');
    }
    // Italic: Ctrl+I
    else if (e.ctrlKey && e.key === 'i') {
      e.preventDefault();
      document.execCommand('italic');
    }
    // Underline: Ctrl+U
    else if (e.ctrlKey && e.key === 'u') {
      e.preventDefault();
      document.execCommand('underline');
    }
    // Heading shortcuts
    else if (e.ctrlKey && e.key >= '1' && e.key <= '3') {
      e.preventDefault();
      const level = parseInt(e.key, 10);
      document.execCommand('formatBlock', false, `h${level}`);
    }
  }

  _createToolbar() {
    const buttons = [];

    // Heading buttons
    [1, 2, 3].forEach(level => {
      buttons.push(this._createButton(`H${level}`, () => {
        document.execCommand('formatBlock', false, `h${level}`);
        this.editor.focus();
      }, `Başlık ${level}`));
    });

    // Text formatting
    buttons.push(this._createButton('B', () => {
      document.execCommand('bold');
      this.editor.focus();
    }, null, 'bold', 'Kalın (Ctrl+B)'));

    buttons.push(this._createButton('İ', () => {
      document.execCommand('italic');
      this.editor.focus();
    }, null, 'italic', 'Italik (Ctrl+I)'));

    buttons.push(this._createButton('S', () => {
      document.execCommand('strikeThrough');
      this.editor.focus();
    }, null, 'strike', 'Üstü çizili'));

    buttons.push(this._createButton('U', () => {
      document.execCommand('underline');
      this.editor.focus();
    }, null, 'underline', 'Altı çizili (Ctrl+U)'));

    buttons.push(this._createButton('{ }', () => {
      document.execCommand('formatBlock', false, 'pre');
      this.editor.focus();
    }, null, 'code', 'Kod bloğu'));

    // Lists
    buttons.push(this._createButton('•', () => {
      document.execCommand('insertUnorderedList');
      this.editor.focus();
    }, null, 'bullet-list', 'Madde işaretli liste'));

    buttons.push(this._createButton('1.', () => {
      document.execCommand('insertOrderedList');
      this.editor.focus();
    }, null, 'ordered-list', 'Numaralı liste'));

    // Block elements
    buttons.push(this._createButton('"', () => {
      document.execCommand('formatBlock', false, 'blockquote');
      this.editor.focus();
    }, null, 'blockquote', 'Alıntı'));

    // Media
    const safeUrl = raw => {
      const u = String(raw || '').trim();
      if (!u) return null;
      try {
        const p = new URL(u, window.location.origin);
        return (p.protocol === 'https:' || p.protocol === 'http:') ? p.href : null;
      } catch (e) {
        return null;
      }
    };

    buttons.push(this._createButton('🖼', async () => {
      const raw = typeof appPrompt === 'function'
        ? await appPrompt('Görsel bağlantısını yapıştır:', { title: 'Görsel ekle', placeholder: 'https://...' })
        : null;
      const url = safeUrl(raw);
      if (url) {
        document.execCommand('insertImage', false, url);
        this.editor.focus();
      }
    }, null, 'image', 'Görsel ekle'));

    buttons.push(this._createButton('🎬', async () => {
      const raw = typeof appPrompt === 'function'
        ? await appPrompt('Video bağlantısını yapıştır (MP4/WebM):', { title: 'Video ekle', placeholder: 'https://...' })
        : null;
      const url = safeUrl(raw);
      if (url) {
        const video = document.createElement('video');
        video.src = url;
        video.controls = true;
        video.style.maxWidth = '100%';
        const selection = window.getSelection();
        if (selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          range.deleteContents();
          range.insertNode(video);
        }
        this.editor.focus();
      }
    }, null, 'video', 'Video ekle'));

    // Link
    buttons.push(this._createButton('🔗', async () => {
      const raw = typeof appPrompt === 'function'
        ? await appPrompt('Bağlantı adresini yapıştır:', { title: 'Bağlantı ekle', placeholder: 'https://...' })
        : null;
      const url = safeUrl(raw);
      if (url) {
        document.execCommand('createLink', false, url);
        this.editor.focus();
      }
    }, null, 'link', 'Bağlantı ekle'));

    // History
    buttons.push(this._createButton('↶', () => {
      document.execCommand('undo');
      this.editor.focus();
    }, null, 'undo', 'Geri al (Ctrl+Z)'));

    buttons.push(this._createButton('↷', () => {
      document.execCommand('redo');
      this.editor.focus();
    }, null, 'redo', 'Yinele (Ctrl+Y)'));

    this.toolbarEl = document.createElement('div');
    this.toolbarEl.className = 'simple-editor-toolbar';
    this.toolbarEl.setAttribute('role', 'toolbar');
    this.toolbarEl.setAttribute('aria-label', 'Basit editör araçları');
    buttons.forEach(btn => this.toolbarEl.appendChild(btn));

    // Insert toolbar before editor
    if (this.editor.parentNode) {
      this.editor.parentNode.insertBefore(this.toolbarEl, this.editor);
    }
  }

  _createButton(label, onClick, activeClass, title) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'simple-editor-toolbar-btn';
    btn.textContent = label;
    btn.title = title || label;
    if (activeClass) btn.dataset.activeClass = activeClass;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      onClick();
    });
    return btn;
  }

  mount() {
    if (this.editor) return; // Already mounted

    this._createEditor();

    // Set initial content from yXmlFragment
    this._loadFromYjs();
  }

  destroy() {
    if (this.toolbarEl) {
      this.toolbarEl.remove();
      this.toolbarEl = null;
    }

    if (this.editor) {
      // Restore mount element
      if (this.mountEl.parentNode) {
        this.mountEl.parentNode.replaceChild(this.mountEl, this.editor);
      }
      this.editor = null;
    }

    this.onChangeCallbacks = [];
  }

  getContent() {
    if (!this.editor) return '';
    return this.editor.innerHTML;
  }

  getText() {
    if (!this.editor) return '';
    return this.editor.textContent;
  }

  onChange(callback) {
    if (typeof callback === 'function') {
      this.onChangeCallbacks.push(callback);
    }
  }

  // Public method to update content from outside (e.g., when yjs syncs)
  setContent(html) {
    if (!this.editor) return;
    this.editor.innerHTML = html;
    this._lastContent = html;
    this._updatePlaceholder();
  }
}

// Global export
window.SimpleEditor = SimpleEditor;