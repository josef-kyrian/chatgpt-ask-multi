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

/** Tlačítko i klávesová zkratka přijímají stejně dlouhé označené pasáže. */
const minimumQuoteLength = 2;

/** Označená pasáž uchovaná jen během kombinace s modifikační klávesou. */
interface PageSelection {
	/** Text pro společnou akci tlačítka a klávesové zkratky. */
	text: string;
	/** Poloha nabídky i po případném přesunu výběru do promptu. */
	bounds: DOMRect;
}

/** Tyto klávesy mohou před znakem > vyvolat automatický focus promptu. */
const shortcutModifierKeys = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta']);

/** Najde editor rozepsané zprávy bez závislosti na interním stavu aplikace ChatGPT. */
function findComposer(): HTMLElement | null {
	return (
		document.getElementById('prompt-textarea') ??
		(document.querySelector('form div[contenteditable="true"]') as HTMLElement | null) ??
		(document.querySelector('form textarea') as HTMLElement | null)
	);
}

/** Při změně výběru uchová místo, kam patří příští citace z odpovědi. */
function rememberComposerCursor(): void {
	const editor = findComposer();
	if (editor) {
		composer.rememberCursor(editor);
	}
}

// ---------- Floating "📎 Quote" button near any selection ----------
// When the user highlights text anywhere on a ChatGPT page, this button
// appears next to the selection. Clicking it or pressing ">"
// appends the selected text to the composer as a Markdown blockquote.

/** Jediné plovoucí tlačítko znovu používané pro další označené pasáže. */
let selectionBtn: HTMLButtonElement | null = null;

/** Opakování držené zkratky nesmí po přesunu focusu psát další znaky do promptu. */
let quoteShortcutKeyCode: string | null = null;

/** Výběr před přesunem focusu platný pouze do další klávesy nebo ukončení kombinace. */
let quoteShortcutSelection: PageSelection | null = null;

/** Schová nabídku citování, aniž by zasahovala do výběru nebo kurzoru editoru. */
function hideSelectionButton(): void {
	if (selectionBtn) {
		selectionBtn.style.display = 'none';
	}
}

/** Tlačítko i klávesnice sdílejí vložení, focus, scroll a zobrazení případné chyby. */
function quoteText(text: string): void {
	quoteShortcutSelection = null;
	const editor = findComposer();
	if (editor && composer.insertQuote(editor, text)) {
		hideSelectionButton();
		return;
	}
	if (selectionBtn) {
		selectionBtn.textContent = '⚠ Quote failed';
		selectionBtn.title = 'Could not insert the quote. Click in the message box and select the passage again.';
	}
}

/** Kliknutí na nabídku ponechá označenou pasáž dostupnou až do vložení. */
function preventSelectionButtonFocus(event: MouseEvent): void {
	event.preventDefault();
}

/** Nabídne vložení vybrané pasáže a případné selhání oznámí přímo na tlačítku. */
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
	/** Vybraný text je snapshot; změna browserového výběru při focusu ho neztratí. */
	button.onclick = () => {
		quoteText(text);
	};
	const x = Math.min(window.innerWidth - 110, bounds.right - 8);
	const y = Math.min(window.innerHeight - 40, bounds.bottom + 6);
	button.style.display = 'block';
	button.style.left = `${Math.max(8, x)}px`;
	button.style.top = `${Math.max(8, y)}px`;
}

/** Zobrazí nabídku až nad ustáleným výběrem po uvolnění myši. */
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

/** Dokončení označení textu nabídne citování, kliknutí na nabídku ji neregeneruje. */
function handleSelectionMouseUp(event: MouseEvent): void {
	if (selectionBtn?.contains(event.target as Node)) {
		return;
	}
	setTimeout(showCurrentSelection, 10);
}

/** Uloží kurzor ještě před tím, než další kliknutí přesune výběr mimo editor. */
function handleSelectionMouseDown(event: MouseEvent): void {
	rememberComposerCursor();
	if (selectionBtn?.contains(event.target as Node)) {
		return;
	}
	quoteShortcutSelection = null;
	hideSelectionButton();
}

/** Rozliší výběr uvnitř formulářů a rich-text editorů od citované pasáže na stránce. */
function isEditingTarget(target: EventTarget | null): boolean {
	const element = target instanceof HTMLElement ? target : target instanceof Node ? target.parentElement : null;
	return !!element && (element.isContentEditable || !!element.closest('input, textarea, select, [role="textbox"]'));
}

/** Focus může zůstat v promptu; o citování rozhoduje umístění skutečného výběru. */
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

/** Znak > cituje aktuální výběr mimo vstupní pole, nezávisle na rozložení klávesnice. */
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
	// Nabídka zajistí stejnou chybovou zpětnou vazbu i při čistě klávesovém výběru.
	showSelectionButton(selection.bounds, selection.text);
	quoteText(selection.text);
}

/** Ukončí drženou zkratku až po uvolnění její klávesy, nikoli samotného Shiftu. */
function handleQuoteKeyUp(event: KeyboardEvent): void {
	if (event.code === quoteShortcutKeyCode) {
		quoteShortcutKeyCode = null;
	}
	if (shortcutModifierKeys.has(event.key)) {
		quoteShortcutSelection = null;
	}
}

/** Ztracený keyup při přepnutí okna nesmí blokovat další běžné psaní. */
function clearQuoteShortcut(): void {
	quoteShortcutKeyCode = null;
	quoteShortcutSelection = null;
}

document.addEventListener('selectionchange', rememberComposerCursor);
document.addEventListener('mouseup', handleSelectionMouseUp);
document.addEventListener('mousedown', handleSelectionMouseDown);
// Zachycení na window při document_start předchází automatickému focusu stránky.
window.addEventListener('keydown', handleQuoteKeyDown, true);
window.addEventListener('keyup', handleQuoteKeyUp, true);
window.addEventListener('blur', clearQuoteShortcut);
