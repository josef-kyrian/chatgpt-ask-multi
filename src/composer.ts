/**
 * Vkládání citací vlastní jen kurzor a nově vložený obsah; existující dokument
 * ponechává editoru, aby zachoval formátování a historii změn.
 */

/** Slabé reference oddělují kurzory různých instancí editoru při navigaci stránky. */
const cursors = new WeakMap<HTMLElement, Range | number>();

/** Každý editor vlastní nejvýše jednu čekající kontrolu viditelnosti kurzoru. */
const cursorRevealFrames = new WeakMap<HTMLElement, number>();

/** Druhý snímek zohlední překreslení promptu naplánované stránkou během prvního. */
const cursorRevealFrameCount = 2;

/** Malý odstup drží celý caret uvnitř obalu i při zaokrouhlování scrollu na pixely. */
const cursorRevealMargin = 4;

/** Změří i prázdný řádek za vloženým inline obalem, kde samotný caret nemá recty. */
function getCursorRect(editor: HTMLElement): DOMRect | null {
	const selection = window.getSelection();
	if (!selection?.rangeCount || !selection.isCollapsed || !editor.contains(selection.focusNode)) {
		return null;
	}
	const range = selection.getRangeAt(0).cloneRange();
	let rectangle = range.getClientRects().item(0);
	if (!rectangle?.height) {
		let nextNode: Node | null = range.startContainer.childNodes[range.startOffset] ?? null;
		// ChatGPT nechává caret na konci inline obalu; pomocný BR pak leží až vedle něj.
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

/** Odkryje caret ve všech vnořených obalech promptu; vnější stránku neposouvá. */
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
		// Každý posunutý obal změní souřadnice caretu vůči těm zbývajícím.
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
				// Posouvá se jen o část nutnou k odkrytí kurzoru, ne vždy na konec dokumentu.
				top: offset,
				// CSS smooth scroll by prodlužoval dobu, kdy je caret schovaný.
				behavior: 'instant',
			});
		}
	}
}

/** Po událostech vložení odkryje skutečný caret, pokud uživatel mezitím nepřesunul výběr. */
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
	// Živý Range přežije normalizaci textových uzlů bez závislosti na jejich identitě.
	const cursor = selection.getRangeAt(0).cloneRange();
	let remainingFrames = cursorRevealFrameCount;
	/** Layout už zná novou výšku promptu; starší uživatelská akce nesmí přetáhnout scroll zpět. */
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

/** Zapamatuje místo vložení před tím, než uživatel označí citovaný text jinde. */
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

/** Vrátí kurzor do stejného editoru, případně na konec nového nebo změněného dokumentu. */
function restoreCursor(editor: HTMLElement): void {
	const saved = cursors.get(editor);
	editor.focus({
		// Obnovení focusu nesmí odscrollovat prompt k původnímu kurzoru editoru.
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
	// ProseMirror musí převzít obnovený DOM kurzor ještě před synchronním paste handlerem.
	document.dispatchEvent(new Event('selectionchange'));
}

/** Sestaví doslovný Markdown se znakem > na každém řádku vybraného textu. */
function asBlockquote(quote: string): string {
	return quote.split('\n').map(
		/** Prázdný řádek zůstává součástí jedné víceřádkové citace. */
		(line) => line ? `> ${line}` : '>',
	).join('\n');
}

/** Vloží Markdown jako obyčejný text a dvě zalomení nechají jeden prázdný řádek pro komentář. */
function pasteQuote(editor: HTMLElement, markdown: string): boolean {
	const paragraph = document.createElement('p');
	// Clipboard kontrakt ProseMirror: nový odstavec, otevřený konec pro kurzor před případným zbytkem textu.
	paragraph.setAttribute('data-pm-slice', '0 1 []');
	for (const line of markdown.split('\n')) {
		paragraph.append(document.createTextNode(line), document.createElement('br'));
	}
	// Poslední BR clipboard parser ignoruje; dvě předchozí zachovají doslovné \n\n.
	paragraph.append(document.createElement('br'), document.createElement('br'));

	const clipboard = new DataTransfer();
	clipboard.setData('text/html', paragraph.outerHTML);
	clipboard.setData('text/plain', `${markdown}\n\n`);
	const event = new ClipboardEvent('paste', {
		// Událost zpracuje stejný handler jako běžné vložení textu do editoru.
		bubbles: true,
		// Převzetí události editorem potvrzuje preventDefault.
		cancelable: true,
		// Data žijí pouze v události; systémová schránka se nečte ani nemění.
		clipboardData: clipboard,
	});
	const previousContent = editor.innerHTML;
	editor.dispatchEvent(event);
	return event.defaultPrevented && editor.innerHTML !== previousContent;
}

/** Vloží citaci na poslední pozici kurzoru a nechá ho za ní připravený k psaní. */
export function insertQuote(editor: HTMLElement, text: string): boolean {
	const quote = text.trim().replace(/\r\n?/g, '\n');
	if (!quote || !editor.isConnected) {
		return false;
	}
	if (editor instanceof HTMLTextAreaElement ? editor.disabled || editor.readOnly : !editor.isContentEditable) {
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
			// React dostane oznámení o změně hodnoty provedené nativním textarea API.
			bubbles: true,
			// Událost popisuje pouze přidanou citaci, nikoli celý rozepsaný prompt.
			data: insertion,
			// Textarea obsahuje prostý text bez strukturovaných bloků.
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
