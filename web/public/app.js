'use strict';

(function () {
  const sourceElement = document.getElementById('source');
  const outputElement = document.getElementById('output');
  const obfuscateButton = document.getElementById('obfuscate');
  const obfuscateLabel = document.getElementById('obfuscate-label');
  const copyButton = document.getElementById('copy');
  const downloadButton = document.getElementById('download');
  const copyStatus = document.getElementById('copy-status');
  const errorBox = document.getElementById('error');
  const languageBox = document.getElementById('language');

  const REQUEST_TIMEOUT_MS = 70000;
  const COPIED_MESSAGE_MS = 1600;

  let busy = false;
  let outputText = '';
  let copiedTimer = null;

  /**
   * Use CodeMirror when the vendored files are present, otherwise keep the
   * plain textarea working. The rest of the page uses the same small API.
   */
  function makeEditor(element, options) {
    if (window.CodeMirror && typeof window.CodeMirror.fromTextArea === 'function') {
      const editor = window.CodeMirror.fromTextArea(element, options);
      return {
        get: () => editor.getValue(),
        set: (value) => {
          editor.setValue(value);
          if (typeof editor.clearHistory === 'function') editor.clearHistory();
        },
        focus: () => editor.focus(),
        onKeydown: (handler) => editor.on('keydown', (editorInstance, event) => handler(event)),
      };
    }
    return {
      get: () => element.value,
      set: (value) => { element.value = value; },
      focus: () => element.focus(),
      onKeydown: (handler) => element.addEventListener('keydown', handler),
    };
  }

  const source = makeEditor(sourceElement, {
    mode: 'lua',
    theme: 'studfuscator',
    lineNumbers: true,
    indentUnit: 2,
    tabSize: 2,
    indentWithTabs: false,
    lineWrapping: false,
    placeholder: 'Paste Lua or Luau code here.',
  });

  const output = makeEditor(outputElement, {
    mode: 'lua',
    theme: 'studfuscator',
    lineNumbers: true,
    indentUnit: 2,
    tabSize: 2,
    indentWithTabs: false,
    lineWrapping: true,
    readOnly: true,
    placeholder: 'Protected source will appear here.',
  });

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.hidden = true;
  }

  function setLanguage(label) {
    if (label) {
      languageBox.textContent = label;
      languageBox.hidden = false;
    } else {
      languageBox.textContent = '';
      languageBox.hidden = true;
    }
  }

  function updateActions() {
    const hasOutput = outputText.length > 0;
    copyButton.disabled = busy || !hasOutput;
    downloadButton.disabled = busy || !hasOutput;
  }

  function setBusy(loading) {
    busy = loading;
    obfuscateButton.disabled = loading;
    obfuscateButton.classList.toggle('is-loading', loading);
    obfuscateButton.setAttribute('aria-busy', loading ? 'true' : 'false');
    obfuscateLabel.textContent = loading ? 'Obfuscating...' : 'Obfuscate';
    updateActions();
  }

  async function runObfuscation() {
    if (busy) return;

    const code = source.get();
    if (!code.trim()) {
      showError('Enter some Lua or Luau code.');
      source.focus();
      return;
    }

    clearError();
    setLanguage('');
    output.set('');
    outputText = '';
    if (copiedTimer) {
      clearTimeout(copiedTimer);
      copiedTimer = null;
    }
    copyStatus.textContent = '';
    setBusy(true);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch('/api/obfuscate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
        signal: controller.signal,
      });

      let data = null;
      try {
        data = await response.json();
      } catch (err) {
        data = null;
      }

      if (!response.ok || !data || data.success !== true || typeof data.output !== 'string') {
        const message = data && typeof data.error === 'string' && data.error
          ? data.error
          : 'Obfuscation failed. Please try again.';
        showError(message);
        return;
      }

      outputText = data.output;
      output.set(outputText);
      setLanguage(typeof data.language === 'string' ? data.language : '');
    } catch (err) {
      if (err && err.name === 'AbortError') {
        showError('Obfuscation took too long. Try a smaller file.');
      } else {
        showError('Could not reach the server. Try again.');
      }
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    document.body.appendChild(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch (err) {
      copied = false;
    }
    document.body.removeChild(area);
    return copied;
  }

  async function copyOutput() {
    if (!outputText || busy) return;
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(outputText);
        copied = true;
      } else {
        copied = fallbackCopy(outputText);
      }
    } catch (err) {
      copied = fallbackCopy(outputText);
    }

    if (copiedTimer) clearTimeout(copiedTimer);
    copyStatus.textContent = copied ? 'Copied' : 'Copy failed';
    copiedTimer = setTimeout(() => {
      copyStatus.textContent = '';
      copiedTimer = null;
    }, COPIED_MESSAGE_MS);
  }

  function downloadOutput() {
    if (!outputText || busy) return;
    const blob = new Blob([outputText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'obfuscated.lua';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  obfuscateButton.addEventListener('click', runObfuscation);
  copyButton.addEventListener('click', copyOutput);
  downloadButton.addEventListener('click', downloadOutput);

  source.onKeydown((event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      runObfuscation();
    }
  });

  updateActions();
})();
