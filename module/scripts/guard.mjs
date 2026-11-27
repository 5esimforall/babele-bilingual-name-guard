const key = value => typeof value === "string"
  ? value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase() : "";

// Require both an identical translation and the precise bilingual output.
// Never treat arbitrary repeated words inside a real name as duplicates.
export function deduplicateName(result, original, translation) {
  const identity = key(original);
  if (!identity || key(translation) !== identity) return result;
  return key(result) === key(`${translation} ${original}`) ? translation : result;
}

const guarded = new WeakSet();
const installed = new WeakSet();
const nameConverters = new Set(["dynamicname", "advancementitemsConverter"]);

export function guardConverter(name, converter) {
  if (typeof converter !== "function" || guarded.has(converter)
    || (!nameConverters.has(name) && name !== "itemsConverter")) return converter;
  const wrapped = function (...args) {
    const [values, translations, data] = args;
    // Snapshot before the upstream converter mutates item objects in memory.
    const originals = name === "itemsConverter" && Array.isArray(values)
      ? values.map(item => ({ id: item?._id, name: item?.name,
        translation: translations?.[item?.name]?.name ?? translations?.[item?._id]?.name })) : null;
    const original = values ?? data?.name;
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
  // Preserve optional converter preparation/extraction hooks.
  for (const hook of ["prepare", "extract"]) if (typeof converter[hook] === "function") {
    wrapped[hook] = converter[hook].bind(converter);
  }
  guarded.add(wrapped);
  return wrapped;
}

/** Install during babele.init, before translation data is loaded. */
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
  const existing = {};
  for (const [name, adapter] of Object.entries(babele.converters ?? {})) {
    const fn = typeof adapter === "function" ? adapter : adapter?.fn;
    const wrapped = guardConverter(name, fn);
    if (wrapped !== fn) existing[name] = wrapped;
  }
  if (Object.keys(existing).length) register.call(babele, existing);
  installed.add(babele);
}
