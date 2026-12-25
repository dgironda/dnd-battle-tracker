/**
 * The books More Monsters can fetch, from two places on GitHub.
 *
 * MONSTER_BOOKS have monsters in the add-on package MPMB's community keeps on
 * GitHub, the one Sheets' Books window reads too, at the same commit. Only
 * creatures a player's sheet has a use for are in it (wild shapes, familiars,
 * mounts, summons), so it's a few from each book, never the whole book.
 *
 * When the commit moves, count again: each book starts at a comment line naming
 * its file, and each monster is a `CreatureList["…"] =` line under it.
 *
 * OPEN_BOOKS are whole books of monsters their publishers gave an open license,
 * which Open5e keeps as data (fromOpen5e.ts reads it). Their names and credits
 * must stay on every monster from them, and public/monster-licenses.html must
 * hold the license and notice of each: add a book to both or neither.
 */
import type { Edition } from './shelf';

export interface MonsterBook {
  id: string;
  name: string;
  /** Its short name, for a row. */
  code: string;
  /** What the package calls its part. */
  file: string;
  count: number;
}

const COMMIT = '70e0394a9257c7a52cf8ec8de660e5510fc19334';
const PACKAGE = `https://raw.githubusercontent.com/safety-orange/Imports-for-MPMB-s-Character-Sheet/${COMMIT}`;

export const PACKAGE_URLS: Record<Edition, string> = {
  '2014': `${PACKAGE}/WotC%205e/all_WotC_5e_pub%2BUA.js`,
  '2024': `${PACKAGE}/WotC%202024/all_WotC_2024_published.js`,
};

/** Oldest first: a newer book wins a shared name. */
export const MONSTER_BOOKS: Record<Edition, MonsterBook[]> = {
  '2014': [
    { id: 'm', code: 'MM', name: 'Monster Manual', file: 'pub_20140930_MM.js', count: 10 },
    { id: 'oota', code: 'OotA', name: 'Out of the Abyss', file: 'pub_20150915_OotA.js', count: 3 },
    { id: 'skt', code: 'SKT', name: "Storm King's Thunder", file: 'pub_20160906_SKT.js', count: 5 },
    { id: 'v', code: 'VGM', name: "Volo's Guide to Monsters", file: 'pub_20161115_VGtM.js', count: 16 },
    { id: 'tftyp', code: 'TftYP', name: 'Tales from the Yawning Portal', file: 'pub_20170404_TftYP.js', count: 4 },
    { id: 'toa', code: 'ToA', name: 'Tomb of Annihilation', file: 'pub_20170919_ToA.js', count: 4 },
    { id: 'x', code: 'XGE', name: "Xanathar's Guide to Everything", file: 'pub_20171121_XGtE.js', count: 1 },
    { id: 'gos', code: 'GoS', name: 'Ghosts of Saltmarsh', file: 'pub_20190521_GoS.js', count: 4 },
    { id: 'dia', code: 'BGDIA', name: "Baldur's Gate: Descent into Avernus", file: 'pub_20190917_DiA.js', count: 1 },
    { id: 'e:rlw', code: 'ERLW', name: 'Eberron: Rising from the Last War', file: 'pub_20191119_ERftLW.js', count: 5 },
    { id: 'w', code: 'EGW', name: "Explorer's Guide to Wildemount", file: 'pub_20200317_EGtW.js', count: 2 },
    { id: 'mot', code: 'MOT', name: 'Mythic Odysseys of Theros', file: 'pub_20200721_MOT.js', count: 1 },
    { id: 'rotf', code: 'IDRotF', name: 'Icewind Dale: Rime of the Frostmaiden', file: 'pub_20200915_RotF.js', count: 12 },
    { id: 'wbtw', code: 'WBtW', name: 'The Wild Beyond the Witchlight', file: 'pub_20210921_WBtW.js', count: 3 },
    { id: 'ftod', code: 'FTD', name: "Fizban's Treasury of Dragons", file: 'pub_20211019_FToD.js', count: 2 },
    { id: 'scc', code: 'SCC', name: 'Strixhaven: A Curriculum of Chaos', file: 'pub_20211207_SCC.js', count: 5 },
    { id: 'cotn', code: 'CotN', name: 'Critical Role: Call of the Netherdeep', file: 'pub_20220315_CotN.js', count: 1 },
    { id: 's:ais', code: 'AAG', name: 'Spelljammer: Adventures in Space', file: 'pub_20220816_Spelljammer.js', count: 5 },
    { id: 'gotg', code: 'BGG', name: 'Bigby Presents: Glory of the Giants', file: 'pub_20230815_GotG.js', count: 2 },
  ],
  '2024': [{ id: 'mm24', code: 'MM', name: 'Monster Manual', file: 'pub_20250218_MM.js', count: 5 }],
};

/** Where Open5e's data is, one file of monsters to a book. */
const OPEN5E = 'https://raw.githubusercontent.com/open5e/open5e-api/3aebcd089acbcd4811c6f5a3cbc483a8d151c8b7/data/v1';

export const openBookUrl = ({ file }: OpenBook) => `${OPEN5E}/${file}/Monster.json`;

export interface OpenBook extends MonsterBook {
  publisher: string;
  /** Said with every monster from it, as its license asks: whose it is, and under what. */
  credit: string;
}

/** Oldest first, as above: the 2023 Tome of Beasts wins over the 2016 one where both have a monster. All written for the 2014 rules. */
export const OPEN_BOOKS: OpenBook[] = [
  { id: 'open:tob', code: 'ToB 2016', name: 'Tome of Beasts (2016)', publisher: 'Kobold Press', file: 'tob', count: 391, credit: '© 2016 Open Design, OGL 1.0a' },
  { id: 'open:tdcs', code: 'TDCS', name: "Tal'Dorei Campaign Setting", publisher: 'Green Ronin', file: 'taldorei', count: 4, credit: '© 2017 Green Ronin Publishing, LLC, OGL 1.0a' },
  { id: 'open:cc', code: 'CC', name: 'Creature Codex', publisher: 'Kobold Press', file: 'cc', count: 356, credit: '© 2018 Open Design LLC, OGL 1.0a' },
  { id: 'open:tob2', code: 'ToB 2', name: 'Tome of Beasts 2', publisher: 'Kobold Press', file: 'tob2', count: 383, credit: '© 2020 Open Design LLC, OGL 1.0a' },
  { id: 'open:mm', code: 'Level Up', name: 'Level Up: Monstrous Menagerie', publisher: 'EN Publishing', file: 'menagerie', count: 586, credit: '© 2021 EN Publishing, OGL 1.0a' },
  { id: 'open:tob3', code: 'ToB 3', name: 'Tome of Beasts 3', publisher: 'Kobold Press', file: 'tob3', count: 397, credit: '© 2022 Open Design LLC, OGL 1.0a' },
  { id: 'open:tob23', code: 'ToB 1', name: 'Tome of Beasts 1 (2023)', publisher: 'Kobold Press', file: 'tob-2023', count: 408, credit: '© 2023 Open Design LLC, OGL 1.0a' },
  { id: 'open:bfrd', code: 'Black Flag', name: 'Black Flag Reference Document', publisher: 'Kobold Press', file: 'blackflag', count: 360, credit: '© Open Design LLC d/b/a Kobold Press, ORC License' },
];

/** Every book that can be ticked for an edition, in the order they're laid down. */
export const booksFor = (edition: Edition): MonsterBook[] => [...MONSTER_BOOKS[edition], ...OPEN_BOOKS];
