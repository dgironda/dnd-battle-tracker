// Small bits of wording used all over: capitals and "1 monster, 2 monsters".

/** "fire" as "Fire". */
export const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** "3 monsters", "1 monster". `many` for a word that doesn't just take an s. */
export const howMany = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;
