import type adminEn from "./admin.en";
import type siteEn from "./site.en";

/** Turns the English message tree into a structural type where every leaf is a string.
 *  Georgian and Russian files are typed with it, so a missing key fails the build. */
type Widen<T> = T extends string ? string : T extends readonly (infer U)[] ? Widen<U>[] : T extends object ? { [K in keyof T]: Widen<T[K]> } : T;

export type SiteMessages = Widen<typeof siteEn>;
export type AdminMessages = Widen<typeof adminEn>;
