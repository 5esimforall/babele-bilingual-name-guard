// @ts-check
/** @typedef {import('../../types/guard.d.ts').BabeleConverterFn} BabeleConverterFn */
/** @typedef {import('../../types/guard.d.ts').BabeleLike} BabeleLike */
/** @typedef {import('../../types/guard.d.ts').GuardItem} GuardItem */
/** @typedef {import('../../types/guard.d.ts').ItemTranslations} ItemTranslations */

/** @param {unknown} value */
const key = value => typeof value === "string"
  ? value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase() : "";

// Require both an identical translation and the precise bilingual output.
// Never treat arbitrary repeated words inside a real name as duplicates.
/**
 * @template T
 * @param {T} result
 * @param {unknown} original
 * @param {unknown} translation
 * @returns {T | string}
 */
export function deduplicateName(result, original, translation) {
  const identity = key(original);
  if (!identity || key(translation) !== identity) return result;
  return key(result) === key(`${translation} ${original}`) ? /** @type {string} */ (translation) : result;
}

/** @type {WeakSet<Function>} */
const guarded = new WeakSet();
/** @type {WeakSet<object>} */
const installed = new WeakSet();
const nameConverters = new Set(["dynamicname", "advancementitemsConverter"]);

/**
 * @template T
 * @param {string} name
 * @param {T} converter
 * @returns {T}
 */
export function guardConverter(name, converter) {
  if (typeof converter !== "function" || guarded.has(converter)
    || (!nameConverters.has(name) && name !== "itemsConverter")) return converter;
  /**
   * @this {unknown}
   * @param {...any} args
   * @returns {any}
   */
  const wrapped = function (...args) {
    const [values, translations, data] = args;
    // Snapshot before the upstream converter mutates item objects in memory.
    /** @type {Array<{ id: string | undefined, name: string | undefined, translation: string | undefined }> | null} */
    const originals = name === "itemsConverter" && Array.isArray(values)
      ? values.map((/** @type {GuardItem} */ item) => ({ id: item?._id, name: item?.name,
        translation: (item?.name !== undefined ? translations?.[item.name]?.name : undefined)
          ?? (item?._id !== undefined ? translations?.[item._id]?.name : undefined) })) : null;
    const original = values ?? data?.name;
    /** @param {any} result @returns {any} */
    const finish = result => {
      if (nameConverters.has(name)) return deduplicateName(result, original, translations);
      if (!originals || !Array.isArray(result)) return result;
      return result.map((item, index) => {
        const matches = item?._id ? originals.filter(row => row.id === item._id) : [originals[index]];
        const before = matches.length === 1 ? matches[0] : null;
        if (!item || !before) return item;
        const cleaned = deduplicateName(item.name, before.name, before.translation);
        return cleaned === item.name ? item : { ...item, name: cleaned };
      });
    };
    const result = converter.apply(this, args);
    return result?.then instanceof Function ? result.then(finish) : finish(result);
  };
  const fn = /** @type {BabeleConverterFn} */ (converter);
  const wrappedFn = /** @type {BabeleConverterFn} */ (wrapped);
  // Preserve optional converter preparation/extraction hooks.
  for (const hook of /** @type {const} */ (["prepare", "extract"])) if (typeof fn[hook] === "function") {
    wrappedFn[hook] = fn[hook].bind(converter);
  }
  guarded.add(wrappedFn);
  return /** @type {T} */ (/** @type {unknown} */ (wrappedFn));
}

/** Install during babele.init, before translation data is loaded. */
/** @param {BabeleLike | null | undefined} babele */
export function installGuard(babele) {
  if (!babele || installed.has(babele)) return;
  const register = babele.registerConverters;
  if (typeof register !== "function") throw new Error("Babele converter registration is unavailable");
  babele.registerConverters = function (converters) {
    const mapped = Object.fromEntries(Object.entries(converters ?? {}).map(([name, converter]) =>
      [name, guardConverter(name, converter)]));
    return register.call(this, mapped);
  };
  // Babele 2.9.1 snapshots contain FunctionalConverter adapters. Also handle
  // registrations from another babele.init listener that ran before ours.
  /** @type {Record<string, BabeleConverterFn>} */
  const existing = {};
  for (const [name, adapter] of Object.entries(babele.converters ?? {})) {
    const fn = typeof adapter === "function" ? adapter : adapter?.fn;
    if (!fn) continue;
    const wrapped = guardConverter(name, fn);
    if (wrapped !== fn) existing[name] = wrapped;
  }
  if (Object.keys(existing).length) register.call(babele, existing);
  installed.add(babele);
}
