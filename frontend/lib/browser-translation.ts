interface TranslationGroup {
  parent: Node;
  texts: Text[];
  wrappers: Node[];
  originalFirst?: string;
}

interface Merge {
  parent: Node;
  first: Text;
  removed: Text[];
  confirmed: boolean;
  originalFirst?: string;
}

const installed = Symbol.for("solutionforge.browserTranslation");

function isText(node: Node | null | undefined): node is Text {
  return !!node && node.nodeType === Node.TEXT_NODE;
}

function isFont(node: Node | null | undefined): node is HTMLElement {
  return !!node && node.nodeType === Node.ELEMENT_NODE && node.nodeName === "FONT";
}

function translatedPage(): boolean {
  const root = document.documentElement;
  return !!root && (root.classList.contains("translated-ltr") || root.classList.contains("translated-rtl"));
}

function isTranslation(node: Node | null | undefined): node is HTMLElement {
  if (!isFont(node)) return false;
  return (
    translatedPage() ||
    node.style.verticalAlign === "inherit" ||
    node.hasAttribute("_msttexthash") ||
    node.hasAttribute("_msthash")
  );
}

export function installBrowserTranslationSupport(): void {
  if (typeof window === "undefined" || typeof MutationObserver === "undefined") return;
  const proto = Node.prototype as Node & { [installed]?: boolean };
  if (proto[installed]) return;
  Object.defineProperty(proto, installed, { value: true });

  const nativeRemove = Node.prototype.removeChild;
  const nativeInsert = Node.prototype.insertBefore;
  const nativeAppend = Node.prototype.appendChild;
  const nativeNormalize = Node.prototype.normalize;

  const groups = new WeakMap<Node, TranslationGroup>();
  const wrapperGroups = new WeakMap<Node, TranslationGroup>();
  const pending = new WeakMap<Node, HTMLElement[]>();
  const merges = new WeakMap<Text, Merge>();
  let changes = new WeakMap<Text, string>();
  let unconfirmed = new Set<Merge>();

  function clear(group: TranslationGroup) {
    for (const text of group.texts) {
      if (groups.get(text) === group) groups.delete(text);
    }
    for (const wrapper of group.wrappers) {
      if (wrapperGroups.get(wrapper) === group) wrapperGroups.delete(wrapper);
    }
  }

  function confirmMerge(merge: Merge) {
    if (merge.confirmed) return;
    merge.confirmed = true;
    const group: TranslationGroup = {
      parent: merge.parent,
      texts: [merge.first, ...merge.removed],
      wrappers: [merge.first],
      originalFirst: merge.originalFirst,
    };
    for (const text of group.texts) groups.set(text, group);
  }

  function checkMerge(merge: Merge) {
    const old = changes.get(merge.first);
    if (old === undefined) return;
    const added = merge.removed.map((text) => text.data).join("");
    if (merge.first.data === old + added) {
      merge.originalFirst = old;
      confirmMerge(merge);
    }
  }

  function precedingTranslations(node: Node): HTMLElement[] {
    const direct = pending.get(node) || [];
    const result: HTMLElement[] = [];
    for (const font of direct) {
      result.push(...precedingTranslations(font), font);
      pending.delete(font);
    }
    pending.delete(node);
    return result;
  }

  function recordReplacement(parent: Node, removed: Node, replacements: HTMLElement[]) {
    const wrappers = replacements.filter((font) => font.parentNode === parent);
    if (!wrappers.length) return false;

    if (isText(removed)) {
      const existing = groups.get(removed);
      if (existing && existing.parent === parent) {
        for (const wrapper of existing.wrappers) wrapperGroups.delete(wrapper);
        existing.wrappers = wrappers;
        for (const wrapper of wrappers) wrapperGroups.set(wrapper, existing);
      } else {
        const group: TranslationGroup = { parent, texts: [removed], wrappers };
        groups.set(removed, group);
        for (const wrapper of wrappers) wrapperGroups.set(wrapper, group);
      }
      merges.delete(removed);
      return true;
    }

    const existing = wrapperGroups.get(removed);
    if (existing && existing.parent === parent) {
      wrapperGroups.delete(removed);
      existing.wrappers = existing.wrappers.flatMap((wrapper) => (wrapper === removed ? wrappers : [wrapper]));
      for (const wrapper of wrappers) wrapperGroups.set(wrapper, existing);
      return true;
    }
    return false;
  }

  function process(records: MutationRecord[]) {
    for (const record of records) {
      if (record.type === "characterData") {
        if (isText(record.target)) {
          const text = record.target;
          if (!changes.has(text) || !merges.has(text)) changes.set(text, record.oldValue ?? "");
          const merge = merges.get(text);
          if (merge) checkMerge(merge);
        }
        continue;
      }
      if (record.type !== "childList") continue;

      const parent = record.target;
      const added = Array.from(record.addedNodes);
      const removed = Array.from(record.removedNodes);

      if (added.length && removed.length) {
        const fonts = added.filter(isTranslation);
        if (fonts.length === added.length) {
          if (removed.length === added.length) {
            removed.forEach((node, index) => recordReplacement(parent, node, [fonts[index]]));
          } else if (removed.length === 1) {
            recordReplacement(parent, removed[0], fonts);
          } else if (removed.every(isText)) {
            const group: TranslationGroup = { parent, texts: removed as Text[], wrappers: fonts };
            for (const text of group.texts) groups.set(text, group);
            for (const font of fonts) wrapperGroups.set(font, group);
          }
          continue;
        }
      }

      for (const node of added) {
        if (isTranslation(node) && record.nextSibling) {
          const list = pending.get(record.nextSibling) || [];
          if (!list.includes(node)) list.push(node);
          pending.set(record.nextSibling, list);
        }
        if (isText(node)) {
          const group = groups.get(node);
          if (group && group.parent === parent && group.wrappers[0] !== node) {
            // The translator restored this original text node.
            group.texts = group.texts.filter((text) => text !== node);
            groups.delete(node);
            if (!group.texts.length) clear(group);
          }
        }
      }

      for (const node of removed) {
        if (!isText(node) && !isFont(node)) continue;
        const replacements = precedingTranslations(node);
        if (replacements.length && recordReplacement(parent, node, replacements)) continue;

        if (isText(node) && isText(record.previousSibling)) {
          const first = record.previousSibling;
          let merge = merges.get(first);
          if (merge?.confirmed) {
            // A later removal is independent unless another normalization occurs.
            merge = undefined;
          }
          if (!merge || merge.parent !== parent) {
            merge = { parent, first, removed: [], confirmed: false };
            merges.set(first, merge);
          }
          merge.removed.push(node);
          unconfirmed.add(merge);
          checkMerge(merge);
        }
      }
    }
  }

  function finishBatch() {
    for (const merge of unconfirmed) {
      if (!merge.confirmed && merges.get(merge.first) === merge) merges.delete(merge.first);
    }
    unconfirmed = new Set();
    changes = new WeakMap();
  }

  const observer = new MutationObserver((records) => {
    process(records);
    finishBatch();
  });
  observer.observe(document, {
    childList: true,
    subtree: true,
    characterData: true,
    characterDataOldValue: true,
  });

  function flush() {
    process(observer.takeRecords());
  }

  function firstWrapper(group: TranslationGroup): Node | null {
    let first: Node | null = null;
    for (const wrapper of group.wrappers) {
      if (wrapper.parentNode !== group.parent) continue;
      if (!first || first.compareDocumentPosition(wrapper) & Node.DOCUMENT_POSITION_PRECEDING) {
        first = wrapper;
      }
    }
    return first;
  }

  function restore(group: TranslationGroup): boolean {
    const anchor = firstWrapper(group);
    if (!anchor) return false;
    clear(group);
    if (group.originalFirst !== undefined && group.texts.length > 1) {
      const first = group.texts[0];
      const combined = group.originalFirst + group.texts.slice(1).map((text) => text.data).join("");
      if (first.data === combined) first.data = group.originalFirst;
    }
    const insertionPoint = group.texts.includes(anchor as Text) ? anchor.nextSibling : anchor;
    for (const text of group.texts) {
      if (text.parentNode === null || text === anchor || group.wrappers.some((wrapper) => wrapper.contains(text))) {
        nativeInsert.call(group.parent, text, insertionPoint);
      }
      if (isText(text)) merges.delete(text);
    }
    for (const wrapper of group.wrappers) {
      if (wrapper.parentNode === group.parent && !group.texts.includes(wrapper as Text)) {
        nativeRemove.call(group.parent, wrapper);
      }
    }
    return true;
  }

  function groupFor(node: Node | null | undefined, parent?: Node): TranslationGroup | undefined {
    if (!isText(node)) return undefined;
    if (parent && node.parentNode === parent) {
      const current = groups.get(node);
      return current && current.wrappers[0] === node ? current : undefined;
    }
    flush();
    const group = groups.get(node);
    if (group && (!parent || group.parent === parent)) return group;

    // Some translators move the original text into their wrapper.
    if (parent && node.parentNode) {
      let current: Node = node;
      while (current.parentNode && current.parentNode !== parent && isTranslation(current.parentNode)) {
        current = current.parentNode;
      }
      if (current !== node && current.parentNode === parent) {
        const wrapped: TranslationGroup = { parent, texts: [node], wrappers: [current] };
        groups.set(node, wrapped);
        wrapperGroups.set(current, wrapped);
        return wrapped;
      }
    }
    return undefined;
  }

  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child && child.parentNode === this && !(isText(child) && groups.has(child))) {
      return nativeRemove.call(this, child) as T;
    }
    const group = groupFor(child, this);
    if (group && restore(group)) {
      if (child.parentNode === this) return nativeRemove.call(this, child) as T;
    }
    if (isText(child) && !child.parentNode && translatedPage()) return child;
    return nativeRemove.call(this, child) as T;
  };

  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, child: Node | null): T {
    const inserted = isText(node) && node.parentNode !== this ? groupFor(node) : undefined;
    if (inserted) {
      // Allow the translator to put the original text back when reverting.
      if (child && inserted.wrappers.includes(child)) {
        clear(inserted);
        return nativeInsert.call(this, node, child) as T;
      }
      restore(inserted);
    }

    if (child && child !== node) {
      const reference = groupFor(child, this);
      if (reference) {
        if (reference.texts[0] === child && reference.wrappers[0] !== child) {
          const anchor = firstWrapper(reference);
          if (anchor) return nativeInsert.call(this, node, anchor) as T;
        }
        if (!(reference.wrappers[0] === child)) restore(reference);
      } else if (isText(child) && !child.parentNode && child.parentNode !== this && translatedPage()) {
        return nativeAppend.call(this, node) as T;
      }
    }
    return nativeInsert.call(this, node, child) as T;
  };

  Node.prototype.appendChild = function <T extends Node>(this: Node, node: T): T {
    if (isText(node) && node.parentNode !== this) {
      const group = groupFor(node);
      if (group) restore(group);
    }
    return nativeAppend.call(this, node) as T;
  };

  Node.prototype.normalize = function (this: Node) {
    flush();
    const runs: Merge[] = [];
    const collect = (parent: Node) => {
      let child = parent.firstChild;
      while (child) {
        if (isText(child) && isText(child.nextSibling)) {
          const removed: Text[] = [];
          let next: ChildNode | null = child.nextSibling;
          while (isText(next)) {
            const text: Text = next;
            removed.push(text);
            next = text.nextSibling;
          }
          runs.push({ parent, first: child as Text, removed, confirmed: false, originalFirst: (child as Text).data });
          child = next;
        } else {
          child = child.nextSibling;
        }
      }
    };
    if (this.nodeType === Node.ELEMENT_NODE || this.nodeType === Node.DOCUMENT_NODE || this.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
      collect(this);
      const walker = document.createTreeWalker(this, NodeFilter.SHOW_ELEMENT);
      while (walker.nextNode()) collect(walker.currentNode);
    }
    nativeNormalize.call(this);
    if (runs.length) {
      flush();
      for (const run of runs) {
        if (run.removed.every((text) => text.parentNode === null)) {
          const existing = groups.get(run.first);
          if (existing && existing.wrappers[0] === run.first) {
            for (const text of run.removed) {
              if (!existing.texts.includes(text)) existing.texts.push(text);
              groups.set(text, existing);
            }
          } else {
            confirmMerge(run);
          }
        }
      }
    }
  };

  function patchTextSetter(target: object, property: string) {
    const descriptor = Object.getOwnPropertyDescriptor(target, property);
    if (!descriptor?.set || !descriptor.configurable) return;
    const set = descriptor.set;
    Object.defineProperty(target, property, {
      ...descriptor,
      set(this: Node, value: unknown) {
        if (isText(this)) {
          let group: TranslationGroup | undefined;
          if (!this.parentNode || isFont(this.parentNode)) {
            group = groupFor(this);
          } else {
            group = groups.get(this);
          }
          if (group) restore(group);
        }
        set.call(this, value);
      },
    });
  }

  patchTextSetter(Node.prototype, "nodeValue");
  patchTextSetter(Node.prototype, "textContent");
  patchTextSetter(CharacterData.prototype, "data");
}
