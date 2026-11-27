export interface GuardItem {
  _id?: string;
  name?: string;
  [key: string]: unknown;
}

export interface ItemTranslationEntry {
  name?: string;
  [key: string]: unknown;
}

export type ItemTranslations = Record<string, ItemTranslationEntry | undefined>;

export type BabeleConverterFn = ((...args: any[]) => any) & {
  prepare?: (...args: any[]) => any;
  extract?: (...args: any[]) => any;
};

export interface BabeleFunctionalAdapter {
  fn?: BabeleConverterFn;
}

export type BabeleRegistryEntry = BabeleConverterFn | BabeleFunctionalAdapter;

export interface BabeleLike {
  registerConverters(converters: Record<string, BabeleConverterFn>): unknown;
  converters?: Record<string, BabeleRegistryEntry | undefined>;
}
