/**
 * Quote insertion owns the caret and newly inserted content, leaving the existing
 * document to the editor to preserve formatting and undo history.
 */

/** Weak references keep caret positions scoped to editor instances during navigation. */
const cursors = new WeakMap<HTMLElement, Range | number>();

/** Each editor owns at most one pending caret visibility check. */
const cursorRevealFrames = new WeakMap<HTMLElement, number>();

/** The second frame accounts for composer updates scheduled by the page during the first. */
const cursorRevealFrameCount = 2;

/** A small margin keeps the entire caret inside the viewport despite scroll rounding. */
const cursorRevealMargin = 4;

/** Measure empty lines after pasted inline wrappers, where the collapsed range has no rectangles. */
function getCursorRect(editor: HTMLElement): DOMRect | null {
	const selection = window.getSelection();
	if (!selection?.rangeCount || !selection.isCollapsed || !editor.contains(selection.focusNode)) {
		return null;
	}
	const range = selection.getRangeAt(0).cloneRange();
	let rectangle = range.getClientRects().item(0);
	if (!rectangle?.height) {
		let nextNode: Node | null = range.startContainer.childNodes[range.startOffset] ?? null;
		// ChatGPT leaves the caret at an inline wrapper's end, with its helper BR as a sibling.
		for (let node: Node | null = range.startContainer; !nextNode && node && node !== editor; node = node.parentNode) {
			nextNode = node.nextSibling;
		}
		if (!nextNode) {
			return null;
		}
		range.selectNode(nextNode);
		rectangle = range.getClientRects().item(0);
	}
	return rectangle?.height ? rectangle : null;
}

/** Reveal the caret through the composer's nested scroll containers without scrolling the page. */
function revealCursor(editor: HTMLElement): void {
	const boundary = editor.closest('form');
	for (let element: HTMLElement | null = editor; element && element !== boundary?.parentElement; element = element.parentElement) {
		if (element === document.body || element === document.documentElement) {
			break;
		}
		const overflow = window.getComputedStyle(element).overflowY;
		if (element.scrollHeight <= element.clientHeight || overflow === 'visible' || overflow === 'clip') {
			continue;
		}
		// Scrolling one container changes the caret coordinates relative to the remaining ancestors.
		const caret = getCursorRect(editor);
		if (!caret) {
			return;
		}
		const viewportTop = element.getBoundingClientRect().top + element.clientTop + cursorRevealMargin;
		const viewportBottom = viewportTop + element.clientHeight - cursorRevealMargin * 2;
		const offset = caret.top < viewportTop
			? Math.floor(caret.top - viewportTop)
			: caret.bottom > viewportBottom ? Math.ceil(caret.bottom - viewportBottom) : 0;
		if (offset) {
			element.scrollBy({
				// Move only by the distance needed to reveal the caret.
				top: offset,
				// Instant scrolling makes the caret visible as soon as insertion finishes.
				behavior: 'instant',
			});
		}
	}
}

/** Reveal the inserted caret after layout unless the user has moved the selection. */
function revealCursorAfterLayout(editor: HTMLElement): void {
	const previousFrame = cursorRevealFrames.get(editor);
	if (previousFrame !== undefined) {
		window.cancelAnimationFrame(previousFrame);
	}
	const selection = window.getSelection();
	if (!selection?.rangeCount || !selection.isCollapsed || !editor.contains(selection.focusNode)) {
		cursorRevealFrames.delete(editor);
		return;
	}
	// A live Range tracks text node normalization without depending on node identity.
	const cursor = selection.getRangeAt(0).cloneRange();
	let remainingFrames = cursorRevealFrameCount;
	/** Use the updated composer dimensions without overriding a newer user action. */
	function revealAfterFrame(): void {
		cursorRevealFrames.delete(editor);
		const currentSelection = window.getSelection();
		if (!editor.isConnected || document.activeElement !== editor || !currentSelection?.rangeCount || !currentSelection.isCollapsed || !editor.contains(currentSelection.focusNode)) {
			return;
		}
		if (currentSelection.getRangeAt(0).compareBoundaryPoints(Range.START_TO_START, cursor) !== 0) {
			return;
		}
		revealCursor(editor);
		remainingFrames -= 1;
		if (remainingFrames > 0) {
			cursorRevealFrames.set(editor, window.requestAnimationFrame(revealAfterFrame));
		}
	}
	cursorRevealFrames.set(editor, window.requestAnimationFrame(revealAfterFrame));
}

/** Remember the insertion point before the user selects quoted text elsewhere. */
export function rememberCursor(editor: HTMLElement): void {
	if (editor instanceof HTMLTextAreaElement) {
		if (document.activeElement === editor) {
			const offset = editor.selectionDirection === 'backward'
				? editor.selectionStart
				: editor.selectionEnd;
			cursors.set(editor, offset);
		}
		return;
	}

	const selection = window.getSelection();
	if (!selection?.focusNode || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) {
		return;
	}

	const range = document.createRange();
	range.setStart(selection.focusNode, selection.focusOffset);
	range.collapse(true);
	cursors.set(editor, range);
}

/** Restore the caret in the same editor, falling back to the end of a new or changed document. */
function restoreCursor(editor: HTMLElement): void {
	const saved = cursors.get(editor);
	editor.focus({
		// Preserve scroll while restoring focus; caret visibility is handled after insertion.
		preventScroll: true,
	});

	if (editor instanceof HTMLTextAreaElement) {
		const offset = typeof saved === 'number' ? Math.min(saved, editor.value.length) : editor.value.length;
		editor.setSelectionRange(offset, offset);
		return;
	}

	const selection = window.getSelection();
	if (!selection) {
		return;
	}

	let range: Range;
	if (saved instanceof Range && editor.contains(saved.startContainer)) {
		range = saved.cloneRange();
	} else {
		range = document.createRange();
		range.selectNodeContents(editor);
		range.collapse(false);
	}
	selection.removeAllRanges();
	selection.addRange(range);
	// Let ProseMirror adopt the restored DOM selection before its synchronous paste handler.
	document.dispatchEvent(new Event('selectionchange'));
}

/** Prefix every source line with a literal Markdown quote marker. */
function asBlockquote(quote: string): string {
	return quote.split('\n').map(
		/** Keep blank lines inside the same multiline quote. */
		(line) => line ? `> ${line}` : '>',
	).join('\n');
}

/** Paste literal Markdown and two line breaks, leaving one blank line before the next comment. */
function pasteQuote(editor: HTMLElement, markdown: string): boolean {
	const paragraph = document.createElement('p');
	// ProseMirror clipboard contract: a new paragraph with an open end before any remaining text.
	paragraph.setAttribute('data-pm-slice', '0 1 []');
	for (const line of markdown.split('\n')) {
		paragraph.append(document.createTextNode(line), document.createElement('br'));
	}
	// The clipboard parser drops the final BR; the preceding two preserve literal \n\n.
	paragraph.append(document.createElement('br'), document.createElement('br'));

	const clipboard = new DataTransfer();
	clipboard.setData('text/html', paragraph.outerHTML);
	clipboard.setData('text/plain', `${markdown}\n\n`);
	const event = new ClipboardEvent('paste', {
		// Use the editor's normal paste handler for the insertion.
		bubbles: true,
		// The editor acknowledges the paste by calling preventDefault.
		cancelable: true,
		// Data lives only in this event; the system clipboard is never read or changed.
		clipboardData: clipboard,
	});
	const previousContent = editor.innerHTML;
	editor.dispatchEvent(event);
	return event.defaultPrevented && editor.innerHTML !== previousContent;
}

/** Accept a live textarea or an explicit editing host, not a child that inherits editability. */
export function isWritableEditor(editor: HTMLElement): boolean {
	if (!editor.isConnected) {
		return false;
	}
	if (editor instanceof HTMLTextAreaElement) {
		return !editor.readOnly && !editor.matches(':disabled');
	}
	return editor.isContentEditable && (editor.contentEditable === 'true' || editor.contentEditable === 'plaintext-only');
}

/** Insert a quote at the last caret position and leave the caret ready for typing. */
export function insertQuote(editor: HTMLElement, text: string): boolean {
	const quote = text.trim().replace(/\r\n?/g, '\n');
	if (!quote || !isWritableEditor(editor)) {
		return false;
	}

	const markdown = asBlockquote(quote);
	rememberCursor(editor);
	restoreCursor(editor);
	if (editor instanceof HTMLTextAreaElement) {
		const offset = editor.selectionStart;
		const before = editor.value.slice(0, offset);
		const separator = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
		const insertion = `${separator}${markdown}\n\n`;
		editor.setRangeText(insertion, offset, offset, 'end');
		editor.dispatchEvent(new InputEvent('input', {
			// Notify React about the change made through the native textarea API.
			bubbles: true,
			// Describe only the inserted quote in the input event.
			data: insertion,
			// Textareas receive plain text without document structure.
			inputType: 'insertText',
		}));
	} else if (!pasteQuote(editor, markdown)) {
		return false;
	}
	rememberCursor(editor);
	if (editor.isContentEditable) {
		revealCursorAfterLayout(editor);
	}
	return true;
}
