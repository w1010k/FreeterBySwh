/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * An expression that runs in an isolated world of a page, where neither the page nor the AI can change it. Its value is an object
 * with functions that read the page.
 * Kept as text: main has no DOM types, and all of it has to be sent to the page.
 *
 * - The value of a password, card or code field is `(hidden)`.
 * - `around`: the text that tells which one of many is meant. The row or list item around it, else the nearest box whose
 *   siblings have the same button, else the nearest box with some text. Not the text of a dialog: the card shows that anyway.
 * - `readText`: only what is shown, without fields and the names of other buttons, and with limits, so a large page is not slow.
 * - `withoutSecrets`: hides card numbers and Korean resident numbers. Account numbers stay, to check a transfer by them.
 * - `isDocument`: looks at the boxes around the caret too, because a large editor can have a field for comments in it.
 * - `drafts`: what the user seems to have written. A one-line field counts when its value is not the first one, or when the
 *   user touched it: React puts the typed text into the first value as well.
 */
export const pageFactsScript = String.raw`(() => {
  const squeeze = s => (s || '').replace(/\s+/g, ' ').trim();
  const parentOf = e => e.assignedSlot || e.parentElement || (e.getRootNode() instanceof ShadowRoot ? e.getRootNode().host : null);
  const closest = (e, test, steps = 1000) => {
    for (let i = 0; e && i < steps; i++, e = parentOf(e)) {
      if (test(e)) {
        return e;
      }
    }
    return null;
  };
  const is = selector => e => !!e.matches && e.matches(selector);
  const attr = (e, name) => (e.getAttribute && e.getAttribute(name)) || '';
  const classOf = e => (typeof e.className === 'string' ? e.className : '');

  const words = text => text.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_.-]+/g, ' ');
  const isSecret = e => is('input')(e) && !/^(button|submit|reset|image|checkbox|radio|file|range|color|hidden)$/.test(e.type) && (
    e.type === 'password'
    || /cc-|one-time-code|current-password|new-password/.test(e.autocomplete || '')
    || /card ?(num|number|no)(?![a-z])|cvc|cvv|otp(code|num|number)?(?![a-z])|주민|(^|[^a-z])ssn(?![a-z])/i.test(words([e.name, e.id, e.placeholder, attr(e, 'aria-label')].join(' ')))
  );
  const isEditable = e => e.isContentEditable
    || is('textarea,[role=textbox],[role=searchbox],[role=combobox]')(e)
    || (is('input')(e) && !/^(button|submit|reset|image|checkbox|radio|file|range|color|hidden)$/.test(e.type));
  const nameOf = e => squeeze(
    attr(e, 'aria-label')
    || [...(e.labels || [])].map(label => label.innerText).join(' ')
    || attr(e, 'aria-labelledby').split(/\s+/).map(id => document.getElementById(id)?.innerText || '').join(' ')
    || e.placeholder || e.title || e.name || e.id
  );
  const isVisible = e => {
    const { width, height } = e.getBoundingClientRect();
    return width > 0 && height > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  const valueOf = e => {
    if (isSecret(e)) {
      return e.value ? '(hidden)' : '';
    }
    if (e.isContentEditable) {
      return squeeze(e.innerText);
    }
    if (/^(checkbox|radio)$/.test(e.type)) {
      return e.checked ? '✓ ' + (nameOf(e) || e.value) : null;
    }
    if (e.matches('select')) {
      return squeeze([...e.selectedOptions].map(option => option.text).join(', '));
    }
    return e.type === 'file' ? [...e.files].map(file => file.name).join(', ') : e.value;
  };
  const kindOf = e => {
    if (isSecret(e)) {
      return 'secret';
    }
    if (e.matches('textarea') || e.isContentEditable) {
      return 'long';
    }
    return isEditable(e) ? 'text' : e.type || e.tagName.toLowerCase();
  };
  const fieldsIn = root => [...root.querySelectorAll('input,textarea,select,[contenteditable=""],[contenteditable=true]')]
    .filter(e => e.type !== 'hidden' && !/^(submit|button|image|reset)$/.test(e.type) && isVisible(e))
    .slice(0, 40)
    .map(e => ({ label: nameOf(e) || e.type || 'text', value: valueOf(e), kind: kindOf(e) }))
    .filter(field => field.value !== null);
  const formFacts = form => form && {
    method: (attr(form, 'method') || 'get').toLowerCase(),
    action: form.action,
    search: attr(form, 'role') === 'search' || !!closest(form, e => attr(e, 'role') === 'search') || !!form.querySelector('input[type=search]'),
    fields: fieldsIn(form)
  };

  const isTextField = e => e.isContentEditable
    || is('textarea,input:not([type]),input[type=text],input[type=email],input[type=url],input[type=tel],input[type=number],[role=textbox]')(e);
  const isSearchField = e => is('[type=search],[role=searchbox]')(e)
    || !!closest(e, x => attr(x, 'role') === 'search')
    || /검색|찾기|search|filter|find/i.test([e.placeholder, attr(e, 'aria-label'), e.name, e.id, e.className].join(' '))
    || (e.tagName === 'INPUT' && !!e.parentElement && (
      /(^|[\s_-])(search|srch|sch|find|finder)([\s_-]|$)/i.test(e.parentElement.className)
      || [...e.parentElement.querySelectorAll('button,[role=button],input[type=submit]')]
        .some(button => /^(검색|찾기|조회|search|find|go)$/i.test(squeeze(button.innerText || attr(button, 'aria-label') || button.value)))
    ));
  const isFinder = e => {
    if (e.tagName !== 'INPUT') {
      return false;
    }
    const box = closest(parentOf(e), x => is('dialog,[role=dialog],[role=search],section,aside')(x)
      || /(^|[\s_-])(pop|popup|layer|modal|dialog|discovery|discover|browse|picker)([\s_-]|$)/i.test(classOf(x)), 5);
    if (!box || box.querySelector('textarea,[contenteditable]')
      || box.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden])').length !== 1) {
      return false;
    }
    const heading = box.querySelector('h1,h2,h3,h4,h5,[role=heading],header,legend,.title,.tit');
    return /검색|찾기|탐색|search|find|browse/i.test(squeeze((heading || {}).innerText));
  };
  const textOf = e => (e.isContentEditable ? squeeze(e.innerText) : squeeze(e.value));
  const pickers = 'select,[role=slider],[role=spinbutton],[role=radio],[role=listbox],'
    + ['range', 'color', 'radio', 'date', 'time', 'datetime-local', 'month', 'week'].map(type => 'input[type=' + type + ']').join();
  const textFields = 'textarea,input,[contenteditable=""],[contenteditable=true],[role=textbox]';
  const isTyped = e => !isSearchField(e) && e.type !== 'password';
  const typedIn = root => [...root.querySelectorAll(textFields)].filter(e => isTextField(e) && isTyped(e)).map(textOf).filter(Boolean);

  const popupClass = /(^|[\s_-])(popup|pop|modal|dialog|layer|overlay|sheet|dropdown|lightbox)([\s_-]|$)/i;
  const repeats = (item, e) => item.parentElement && item.parentElement.children.length >= 2 && [...item.parentElement.children]
    .filter(other => other.tagName === item.tagName && classOf(other).split(' ')[0] === classOf(item).split(' ')[0]).length >= 2;
  const ownText = e => squeeze([...e.childNodes].filter(node => node.nodeType === 3).map(node => node.data).join(' '));

  const maxAroundLength = 320;
  const maxAroundNodes = 1500;
  const controls = 'button,[role=button],[role=combobox],[role=switch],[role=checkbox],[role=radio],[role=option],input,select,textarea,[role=textbox],[contenteditable=""],[contenteditable=true]';
  const chosen = 'aria-checked,aria-pressed,aria-selected'.split(',');
  const isShown = e => (e.checkVisibility ? e.checkVisibility({ visibilityProperty: true }) : true);
  const lettersIn = text => (text.match(/[\p{L}\p{N}]/gu) || []).length;
  const isCard = digits => /^[2-6]/.test(digits) && [...digits].reverse().reduce((sum, digit, i) => {
    const value = Number(digit) * (i % 2 ? 2 : 1);
    return sum + (value > 9 ? value - 9 : value);
  }, 0) % 10 === 0;
  const withoutSecrets = text => text
    .replace(/(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g, found => (isCard(found.replace(/\D/g, '')) ? '(hidden)' : found))
    .replace(/(?<!\d)\d{6} ?- ?[1-8]\d{6}(?!\d)/g, '(hidden)');
  const readText = (root, skipped) => {
    const found = [];
    let length = 0;
    let steps = 0;
    const add = text => {
      if (text) {
        found.push(text);
        length += text.length + 1;
      }
    };
    const childrenOf = node => (node.shadowRoot || (node.localName === 'slot' && node.assignedNodes().length ? { childNodes: node.assignedNodes() } : node)).childNodes;
    const walk = node => {
      if (length > maxAroundLength || ++steps > maxAroundNodes || node === skipped) {
        return;
      }
      if (node.nodeType === 3) {
        add(squeeze(node.data));
      } else if (node.nodeType === 1 && !node.matches('script,style,noscript,template') && isShown(node)) {
        if (node !== root && node.matches(controls)) {
          if (chosen.some(name => attr(node, name) === 'true')) {
            add('✓ ' + squeeze(node.innerText || attr(node, 'aria-label')));
          } else if (node.matches('[aria-haspopup],[role=combobox]:not(input)')) {
            add(squeeze(node.innerText));
          }
        } else {
          [...childrenOf(node)].forEach(walk);
        }
      }
    };
    walk(root);
    const text = withoutSecrets(found.join(' '));
    return text.length > maxAroundLength ? text.slice(0, maxAroundLength) + '…' : text;
  };
  const enoughLetters = 10;
  const isCell = is('td,th,[role=cell],[role=gridcell]');
  const isRow = is('tr,li,article,[role=row],[role=listitem],[role=option],[role=treeitem]');
  const maxSiblings = 30;
  const labelOf = e => squeeze(e.innerText || attr(e, 'aria-label') || e.title || e.value || attr(e, 'src') || classOf(e.firstElementChild || e));
  /** One of its siblings has a control just like this one, so the control alone does not say which is meant. */
  const isOneOfMany = (box, control) => !isCell(box) && !!box.parentElement && box.parentElement !== document.body
    && [...box.parentElement.children].slice(0, maxSiblings).some(other => other !== box && other.tagName === box.tagName
      && [...other.querySelectorAll(control.tagName)].slice(0, maxSiblings).some(found => labelOf(found) === labelOf(control)));
  const isDialog = is('dialog,[role=dialog],[role=alertdialog],[aria-modal=true]');
  const maxAroundSteps = 12;
  const around = target => {
    const base = baseOf(target);
    const e = base.nodeType === 1 ? base : base.parentElement;
    const picture = is('img')(e) ? e : e.querySelector('img');
    const file = picture && !nameOf(e) && !squeeze(e.innerText) && !picture.alt && /^https?:/.test(picture.src) ? new URL(picture.src).pathname.split('/').pop() : '';
    let little = '';
    let near = '';
    let item = '';
    for (let x = parentOf(e), i = 0; x && i < maxAroundSteps && x !== document.body && !isDialog(x) && !isDialog(e); x = parentOf(x), i++) {
      const text = item && !isRow(x) ? '' : readText(x, e);
      const letters = lettersIn(text);
      if (letters >= 2 && isRow(x)) {
        return { text, isItem: true, file };
      }
      little = little || (letters >= 2 ? text : '');
      near = near || (letters >= enoughLetters && !isCell(x) ? text : '');
      item = item || (letters >= 2 && isOneOfMany(x, e) ? text : '');
    }
    const inBody = item || near || little || isDialog(e) || closest(e, isDialog) ? '' : readText(document.body, e);
    return { text: item || near || little || (lettersIn(inBody) >= 2 ? inBody : ''), isItem: !!item, file };
  };
  /** Not told for what is dropped on a part of itself, or follows the mouse. */
  const placeName = (target, dragged) => {
    const own = dragged && (closest(dragged, x => isRow(x) || attr(x, 'draggable') === 'true', 4) || dragged);
    if (own && closest(target, x => x === own)) {
      return '';
    }
    const place = closest(target, x => !!x.matches && !x.matches(controls) && lettersIn(readText(x, null)) >= 2);
    return place ? readText(place, null).slice(0, 80) : '';
  };

  const editorOf = e => {
    let root = closest(e, x => x.isContentEditable);
    while (root && root.parentElement && root.parentElement.isContentEditable) {
      root = root.parentElement;
    }
    return root;
  };
  const linesOf = root => (root.innerText || '').replace(/\u200b/g, '').split('\n');
  const minDocumentHeight = 200;
  const minDocumentLines = 3;
  const sends = /보내기|전송|발송|답글|댓글|메시지|등록|게시|send|reply|comment|message|chat|post|submit/i;
  const isDocument = e => {
    const root = editorOf(e);
    if (!root || root.getBoundingClientRect().height < minDocumentHeight || linesOf(root).filter(line => line.trim()).length < minDocumentLines) {
      return false;
    }
    const caret = getSelection().anchorNode;
    const boxes = [root];
    for (let x = caret && root.contains(caret) ? caret : e; x && x !== root; x = parentOf(x)) {
      boxes.push(x);
    }
    const names = boxes.flatMap(x => [...['aria-label', 'aria-placeholder', 'placeholder', 'data-placeholder'].map(name => attr(x, name)), x.id, classOf(x)]);
    if (names.some(name => sends.test(name)) || closest(root, is('form,dialog,[role=dialog],[aria-modal=true]'))) {
      return false;
    }
    const near = closest(parentOf(root), x => x.querySelector('button,[role=button],input[type=submit]'), 6);
    return !near || ![...near.querySelectorAll('button,[role=button],input[type=submit]')]
      .some(button => sends.test([button.innerText, attr(button, 'aria-label'), button.title, button.value].join(' ')));
  };
  const charsOf = text => (text || '').replace(/[\s\u200b\ufeff•◦▪]/g, '');
  const caretBlock = root => {
    const { anchorNode, anchorOffset } = getSelection();
    if (!anchorNode || !root.contains(anchorNode)) {
      return null;
    }
    const inline = is('span,b,i,u,s,a,em,strong,code,mark,small,sub,sup,font,label');
    const block = closest(anchorNode.nodeType === 1 ? anchorNode : anchorNode.parentElement, x => !inline(x)) || root;
    const part = document.createRange();
    part.selectNodeContents(block);
    part.setEnd(anchorNode, anchorOffset);
    const head = charsOf(part.toString());
    part.selectNodeContents(block);
    part.setStart(anchorNode, anchorOffset);
    return { block, head, tail: charsOf(part.toString()) };
  };
  let edited = null;
  const watchLines = target => {
    const root = editorOf(target);
    edited = root && {
      root, caret: caretBlock(root), text: charsOf(root.innerText), lines: linesOf(root).length, parts: [...root.querySelectorAll('*')].filter(e => e.localName !== 'br')
    };
  };
  /** All that was there is still there and in its place, and there is one line more: what a page does that sent the text differs in one of these. */
  const hasNewLine = () => {
    if (!edited || !edited.caret || !edited.root.isConnected || !edited.root.isContentEditable) {
      return false;
    }
    const { root, caret, text, lines, parts } = edited;
    const now = caretBlock(root);
    return !!now && charsOf(root.innerText) === text && linesOf(root).length > lines && parts.every(e => e.isConnected && root.contains(e))
      && charsOf(caret.block.innerText).startsWith(caret.head) && now.tail === caret.tail;
  };

  const baseOf = target => closest(target, is('a,button,input,select,textarea,summary,label,option,[role],[onclick],[contenteditable]')) || target;
  const facts = target => {
    const base = baseOf(target);
    const link = closest(base, is('a[href],area[href]'));
    const form = base.form || closest(base, is('form'));
    const dialog = closest(base, is('dialog,[role=dialog],[role=alertdialog],[aria-modal=true]'));
    const around = form || dialog || closest(base, is('[role=region],article,section,main')) || document.body;
    const imageText = squeeze([...base.querySelectorAll('img[alt],svg title')].map(e => e.alt || e.textContent).join(' '));

    const e = closest(target, is('a,button,input,select,textarea,summary,label,option,[role],[onclick],[contenteditable],li,tr')) || target;
    const role = attr(e, 'role');
    const list = closest(parentOf(e), is('ul,ol,table,tbody,nav,aside,[role=list],[role=listbox],[role=tree],[role=tablist],[role=navigation],[role=grid],[role=table],[role=rowgroup]'), 8);
    const item = closest(e, repeats, 4);
    const isButton = is('button,[role=button]')(e);
    const isSmall = !!item && item !== e && squeeze(e.innerText).length < squeeze(item.innerText).length * 0.6;
    const box = closest(e, is('form,dialog,[role=dialog],[role=alertdialog],[aria-modal=true]'), 30);
    const card = box || closest(parentOf(e), x => x.querySelector?.('textarea,input,[contenteditable],[role=textbox]'), 4);
    const parts = [...e.querySelectorAll('*')].map(ownText).filter(Boolean).slice(0, 12);
    const own = ownText(e);
    if (own) {
      parts.unshift(own);
    }
    const popup = closest(e, x => x !== document.body && popupClass.test(classOf(x)), 30);
    const inPopup = !!popup && !dialog && !closest(e, is('[role=menu],ul,ol'), 30);

    return {
      tag: e.tagName.toLowerCase(),
      role,
      name: nameOf(base) || imageText,
      text: isEditable(base) ? '' : squeeze(base.innerText).slice(0, 120),
      ariaLabel: attr(base, 'aria-label'),
      title: base.title || '',
      value: is('input[type=submit],input[type=button]')(base) ? base.value : '',
      editable: !!isEditable(base),
      secret: !!isSecret(base),
      file: is('input[type=file]')(base),
      picks: is(pickers)(base),
      searchBox: is('[type=search],[role=searchbox]')(base) || /검색|search/i.test(nameOf(base)) || (is('input')(e) && (isSearchField(e) || isFinder(e))),
      link: !!link,
      href: link ? link.href : '',
      sameOrigin: link ? link.origin === location.origin : false,
      onclick: !!link && link.hasAttribute('onclick'),
      submit: is('button:not([type]),button[type=submit],input[type=submit],input[type=image]')(base) && !!base.form,
      form: formFacts(form),
      inDialog: !!dialog || inPopup,
      dialogText: squeeze((dialog || (inPopup ? popup : null) || {}).innerText).slice(0, 400),
      context: fieldsIn(around),
      url: location.href,
      parts,
      rich: parts.length >= 2 && parts.join('').length >= 6,
      isItem: !!item && (item === e || (!isSmall && (!is('button,[role=button],input')(e) || item.children.length === 1))),
      btnInItem: !!item && item !== e && (isButton || (is('a:not([href]),a[href="#"],[role=button]')(e) && isSmall)),
      inNav: !!closest(e, is('nav,aside,[role=navigation],[role=tree],[role=tablist],[role=menubar],[class*=sidebar],[class*=side-bar],[class*=channel-list],[class*=pagination],[class*=pager],[class*=breadcrumb]'), 30),
      inTabs: !!closest(parentOf(e), x => is('[role=tablist]')(x) || /(^|[\s_-])tabs?([\s_-]|$)/i.test(classOf(x)), 3),
      inMenu: !!closest(e, is('[role=menu],menu'), 30),
      inList: !!list,
      hasState: e.hasAttribute('aria-selected') || e.hasAttribute('aria-current'),
      expander: e.hasAttribute('aria-expanded') || e.hasAttribute('aria-haspopup') || e.matches('summary'),
      pressed: e.hasAttribute('aria-pressed') || role === 'switch' || role === 'checkbox',
      filledNear: card ? typedIn(card).length > 0 : false,
      inForm: !!closest(e, is('form'), 30),
      isDocument: e.isContentEditable && isDocument(e)
    };
  };

  const maxChangedNodes = 200;
  const keepSome = (list, nodes) => list.push(...[...nodes].filter(node => node.nodeType === 1).slice(0, maxChangedNodes - list.length));
  let watched = null;
  const watch = target => {
    watched?.observer.disconnect();
    const e = closest(target, is('a,button,[role],[onclick],li,tr,[tabindex]'), 30) || target;
    const item = closest(e, x => x.parentElement && x.parentElement.children.length >= 2, 4);
    const values = [...document.querySelectorAll(textFields)].filter(isTextField).map(field => [field, textOf(field)]);
    const typed = typedIn(document);
    const state = { url: location.href, item, home: item?.parentElement, values, typed, added: [], removed: [], switched: 0 };
    state.observer = new MutationObserver(records => {
      for (const { type, addedNodes, removedNodes } of records) {
        if (type === 'childList') {
          keepSome(state.added, addedNodes);
          keepSome(state.removed, removedNodes);
        } else {
          state.switched++;
        }
      }
    });
    state.observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['aria-selected', 'aria-current', 'aria-expanded', 'open', 'hidden', 'aria-hidden']
    });
    watched = state;
  };
  const opensPanel = e => {
    if (!e.isConnected) {
      return false;
    }
    const { width, height } = e.getBoundingClientRect();
    if (width < 40 || height < 24) {
      return false;
    }
    return e.matches('dialog,[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[role=tabpanel],[role=region],[aria-modal=true],aside,section,main,[aria-busy=true]')
      || popupClass.test(e.className)
      || /skeleton|loading|spinner|panel|drawer|pane|view/i.test(e.className)
      || !!e.querySelector('dialog,[role=dialog],[role=menu],[aria-busy=true],[class*=skeleton],[class*=loading]')
      || (height >= 60 && e.querySelectorAll('button,a,input,select,textarea,[role=button],[role=menuitem],[role=tab]').length >= 2);
  };
  const popsUp = e => opensPanel(e) && (
    e.matches('dialog,[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[aria-modal=true]')
    || popupClass.test(e.className) || !!e.querySelector('dialog,[role=dialog],[role=menu]')
  );
  const doneText = /(보냈|전송(했|되었|됨|완료)|발송(했|되었|완료)|등록(했|되었|완료)|삭제(했|되었|됨)|완료되었|신청(했|되었|완료)|초대(했|되었)|승인(했|되었)|sent|deleted|posted|submitted|invited|removed|created|success)/i;
  const outcome = () => {
    if (!watched) {
      return null;
    }
    const { url, item, home, typed, added, removed, switched, values } = watched;
    const newText = added.filter(e => e.isConnected).map(e => squeeze(e.innerText)).join('\n');
    return {
      moved: location.href !== url,
      opened: added.some(opensPanel) || switched > 0,
      popped: added.some(popsUp),
      gone: !!(item && !item.isConnected && home?.isConnected)
        || removed.some(e => e.matches('li,tr,[role=listitem],[role=row],[role=option],article') && added.length === 0),
      cleared: values.some(([field, value]) => value && field.isConnected && !textOf(field)),
      echoed: typed.some(text => text.length >= 2 && newText.includes(text)),
      said: doneText.test(newText)
    };
  };

  const inside = root => {
    const documents = root.nodeType === 9 ? [root] : [];
    const inputs = [...root.querySelectorAll('input')];
    for (const e of root.querySelectorAll('*')) {
      for (const inner of [e.shadowRoot, e.tagName === 'IFRAME' && e.contentDocument].filter(Boolean)) {
        const more = inside(inner);
        documents.push(...more.documents);
        inputs.push(...more.inputs);
      }
    }
    return { documents, inputs };
  };
  const filledSecrets = () => {
    const { documents, inputs } = inside(document);
    for (const { defaultView } of documents) {
      if (defaultView) {
        Object.defineProperty(defaultView.Document.prototype, 'cookie', { get: () => '', configurable: true });
      }
    }
    const filled = inputs.filter(e => e.value && isSecret(e));
    return { some: filled.length > 0, shown: filled.some(e => e.type !== 'password' && isVisible(e)) };
  };

  const maxComposers = 3;
  const isTouched = e => is('textarea')(e) || e === document.activeElement || e.matches(':user-valid,:user-invalid');
  const drafts = () => {
    const editors = [...document.querySelectorAll('[role=textbox][contenteditable=true],[role=textbox][contenteditable=""]')];
    const fields = [...document.querySelectorAll('textarea,input')].filter(e => isTextField(e) && !isSearchField(e) && !isSecret(e) && (e.value !== e.defaultValue || isTouched(e)));
    return [...fields.map(e => e.value), ...(editors.length > maxComposers ? [] : editors.map(e => e.innerText))].map(squeeze).filter(Boolean);
  };

  return { facts, around, placeName, watchLines, hasNewLine, watch, outcome, drafts, filledSecrets, typed: () => typedIn(document), secret: e => !!isSecret(e), same: (a, b) => baseOf(a) === baseOf(b) };
})()`;
