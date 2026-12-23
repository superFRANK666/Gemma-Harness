import { useEffect, type RefObject } from 'react';

// Some WebViews break a large insertText into a separate edit for every
// paragraph. Keep it one native, undoable edit. Leave normal typing, IME,
// clipboard events and selections to the platform.
export function useMultilineInput(ref: RefObject<HTMLTextAreaElement | null>) {
  useEffect(() => {
    const input = ref.current!;
    let inserting = false;
    function beforeInput(event: Event) {
      if (inserting || !event.cancelable || event.defaultPrevented || !(event instanceof InputEvent)) return;
      if (event.inputType !== 'insertText' || event.isComposing || document.activeElement !== input) return;
      const text = event.data;
      if (!text || text.length < 512 || input.selectionStart !== input.selectionEnd) return;
      // WebKit may discard a final empty paragraph. Keep ambiguous endings native.
      if (text.endsWith('\n\n') || text.includes('\r') || text.includes('\0')) return;
      let pos = -1;
      for (let line = 0; line < 512; line++) {
        pos = text.indexOf('\n', pos + 1);
        if (pos < 0) return;
      }
      // Only serialize a new plain-text node. Never pass the supplied text as markup.
      const escaped = document.createElement('span');
      escaped.textContent = text.endsWith('\n') ? text + '\n' : text;
      const before = input.value;
      const cursor = input.selectionStart;
      inserting = true;
      try {
        // setRangeText bypasses the native undo stack. If the WebView does not
        // support this editing command, keep its original beforeinput action.
        if (!document.execCommand('insertHTML', false, escaped.outerHTML) && input.value === before) return;
        event.preventDefault();
        const expected = before.slice(0, cursor) + text + before.slice(cursor);
        if (input.value !== expected) {
          // An engine may normalize whitespace. Keep the exact original text.
          input.setRangeText(expected, 0, input.value.length, 'end');
          const end = cursor + text.length;
          input.setSelectionRange(end, end);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      } catch {
        // The default edit is still pending.
      } finally {
        inserting = false;
      }
    }
    input.addEventListener('beforeinput', beforeInput);
    return () => input.removeEventListener('beforeinput', beforeInput);
  }, [ref]);
}
