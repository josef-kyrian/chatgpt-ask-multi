// Inline composer — adds a floating "📎 Quote" button next to any text
// selection on chatgpt.com. Clicking it appends the selection to the
// existing composer at its remembered cursor, followed by one blank line,
// and leaves the cursor after the quote — ready for the user to type their
// comment. Repeating the flow stacks multiple quote+comment blocks
// inside the composer; the user sends the whole thing manually when
// ready.
//
// ChatGPT's own "Ask ChatGPT" popup is left completely alone — users who
// want the native single-quote-reference pill still have it.

import * as composer from './composer';

/** The button and keyboard shortcut share the same minimum selection length. */
const minimumQuoteLength = 2;

/** Text and position of a page selection retained through a modifier-key combination. */
interface PageSelection {
	/** Selected text passed to the shared mouse and keyboard quote action. */
	text: string;
	/** Button position retained if the selection moves into the composer. */
	bounds: DOMRect;
}

/** These modifiers may trigger automatic composer focus before the > character arrives. */
const shortcutModifierKeys = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta']);

/** Recognize the legacy prompt and editors in the current composer input slot. */
const composerEditorSelector = [
	'#prompt-textarea',
	'[data-composer-input]:is(textarea, [contenteditable])',
	'[data-composer-input] :is(textarea, [contenteditable])',
].join(', ');

/** Exclude inactive composer copies without requiring the editor to be in the viewport. */
function isAvailableComposerEditor(editor: HTMLElement): boolean {
	const { width, height } = editor.getBoundingClientRect();
	if (width <= 0 || height <= 0) {
		return false;
	}
	for (let element: HTMLElement | null = editor; element; element = element.parentElement) {
		if (element.hasAttribute('inert')) {
			return false;
		}
		const style = window.getComputedStyle(element);
		if (style.opacity === '0' || style.contentVisibility === 'hidden') {
			return false;
		}
		if (element === editor && style.visibility !== 'visible') {
			return false;
		}
	}
	return true;
}

/** Resolve the live draft at insertion time without guessing between available editors. */
function findComposer(): HTMLElement | null {
	let editor: HTMLElement | null = null;
	for (const candidate of document.querySelectorAll(composerEditorSelector)) {
		if (!(candidate instanceof HTMLElement) || !composer.isWritableEditor(candidate) || !isAvailableComposerEditor(candidate)) {
			continue;
		}
		if (editor) {
			return null;
		}
		editor = candidate;
	}
	return editor;
}

/** Keep the insertion point for the next quote when the browser selection changes. */
function rememberComposerCursor(): void {
	const editor = document.activeElement;
	if (editor instanceof HTMLElement && editor.matches(composerEditorSelector) && composer.isWritableEditor(editor)) {
		composer.rememberCursor(editor);
	}
}

// ---------- Floating "📎 Quote" button near any selection ----------
// When the user highlights text anywhere on a ChatGPT page, this button
// appears next to the selection. Clicking it or pressing ">"
// appends the selected text to the composer as a Markdown blockquote.

/** Reuse one floating button for successive text selections. */
let selectionBtn: HTMLButtonElement | null = null;

/** Suppress held-key repeats after quoting moves focus into the composer. */
let quoteShortcutKeyCode: string | null = null;

/** Preserve the selection before focus moves, until the next key or the combination ends. */
let quoteShortcutSelection: PageSelection | null = null;

/** Hide the quote action without changing the page selection or editor caret. */
function hideSelectionButton(): void {
	if (selectionBtn) {
		selectionBtn.style.display = 'none';
	}
}

/** Mouse and keyboard actions share insertion, focus, scrolling, and failure feedback. */
function quoteText(text: string): void {
	quoteShortcutSelection = null;
	const editor = findComposer();
	if (editor && composer.insertQuote(editor, text)) {
		hideSelectionButton();
		return;
	}
	if (selectionBtn) {
		selectionBtn.textContent = '⚠ Quote failed';
		selectionBtn.title = editor
			? 'Could not insert the quote. Click in the message box and select the passage again.'
			: 'Could not find a single available ChatGPT message box.';
	}
}

/** Keep the selected passage available until the button inserts it. */
function preventSelectionButtonFocus(event: MouseEvent): void {
	event.preventDefault();
}

/** Offer to insert a selected passage and report insertion failures on the button. */
function showSelectionButton(bounds: DOMRect, text: string): void {
	if (!selectionBtn) {
		selectionBtn = document.createElement('button');
		selectionBtn.id = 'mq-sel-btn';
		selectionBtn.type = 'button';
		selectionBtn.addEventListener('mousedown', preventSelectionButtonFocus);
		document.body.appendChild(selectionBtn);
	}
	const button = selectionBtn;
	button.textContent = '📎 Quote';
	button.title = 'Quote selected text (>)';
	/** Capture the selected text so a focus change cannot replace it before insertion. */
	button.onclick = () => {
		quoteText(text);
	};
	const x = Math.min(window.innerWidth - 110, bounds.right - 8);
	const y = Math.min(window.innerHeight - 40, bounds.bottom + 6);
	button.style.display = 'block';
	button.style.left = `${Math.max(8, x)}px`;
	button.style.top = `${Math.max(8, y)}px`;
}

/** Show the quote action once the selection has settled after mouse release. */
function showCurrentSelection(): void {
	const selection = window.getSelection();
	const text = selection?.toString().trim() ?? '';
	if (!selection?.rangeCount || text.length < minimumQuoteLength) {
		hideSelectionButton();
		return;
	}
	const rect = selection.getRangeAt(0).getBoundingClientRect();
	showSelectionButton(rect, text);
}

/** Offer quoting after selection, without rebuilding the button when it is clicked. */
function handleSelectionMouseUp(event: MouseEvent): void {
	if (selectionBtn?.contains(event.target as Node)) {
		return;
	}
	setTimeout(showCurrentSelection, 10);
}

/** Save the caret before another click moves the selection outside the editor. */
function handleSelectionMouseDown(event: MouseEvent): void {
	rememberComposerCursor();
	if (selectionBtn?.contains(event.target as Node)) {
		return;
	}
	quoteShortcutSelection = null;
	hideSelectionButton();
}

/** Distinguish selections in form controls and rich-text editors from passages on the page. */
function isEditingTarget(target: EventTarget | null): boolean {
	const element = target instanceof HTMLElement ? target : target instanceof Node ? target.parentElement : null;
	return !!element && (element.isContentEditable || !!element.closest('input, textarea, select, [role="textbox"]'));
}

/** The selection's location determines quoting eligibility even if the composer retains focus. */
function readPageSelection(): PageSelection | null {
	const selection = window.getSelection();
	const text = selection?.toString().trim() ?? '';
	if (!selection?.rangeCount || text.length < minimumQuoteLength || isEditingTarget(selection.anchorNode) || isEditingTarget(selection.focusNode)) {
		return null;
	}
	return {
		text,
		bounds: selection.getRangeAt(0).getBoundingClientRect(),
	};
}

/** Quote the selection outside editable fields when > is typed, regardless of keyboard layout. */
function handleQuoteKeyDown(event: KeyboardEvent): void {
	if (event.repeat && quoteShortcutKeyCode === event.code) {
		event.preventDefault();
		event.stopImmediatePropagation();
		return;
	}
	if (shortcutModifierKeys.has(event.key)) {
		quoteShortcutSelection = readPageSelection() ?? quoteShortcutSelection;
		return;
	}
	const savedSelection = quoteShortcutSelection;
	quoteShortcutSelection = null;
	if (event.key !== '>' || event.repeat || event.isComposing || event.defaultPrevented || event.metaKey || (event.ctrlKey && !event.getModifierState('AltGraph'))) {
		return;
	}
	const selection = readPageSelection() ?? savedSelection;
	if (!selection) {
		return;
	}
	quoteShortcutKeyCode = event.code;
	event.preventDefault();
	event.stopImmediatePropagation();
	// Keyboard-only selections use the button for the same insertion failure feedback.
	showSelectionButton(selection.bounds, selection.text);
	quoteText(selection.text);
}

/** End repeat suppression when the shortcut key itself is released, independently of Shift. */
function handleQuoteKeyUp(event: KeyboardEvent): void {
	if (event.code === quoteShortcutKeyCode) {
		quoteShortcutKeyCode = null;
	}
	if (shortcutModifierKeys.has(event.key)) {
		quoteShortcutSelection = null;
	}
}

/** Clear shortcut state on window blur so a missed keyup cannot affect later typing. */
function clearQuoteShortcut(): void {
	quoteShortcutKeyCode = null;
	quoteShortcutSelection = null;
}

document.addEventListener('selectionchange', rememberComposerCursor);
document.addEventListener('mouseup', handleSelectionMouseUp);
document.addEventListener('mousedown', handleSelectionMouseDown);
// Capture on window at document_start before the page can redirect focus to the composer.
window.addEventListener('keydown', handleQuoteKeyDown, true);
window.addEventListener('keyup', handleQuoteKeyUp, true);
window.addEventListener('blur', clearQuoteShortcut);
