/**
 * The books that have monsters in the add-on package MPMB's community keeps on
 * GitHub, the one Sheets' Books window reads too, at the same commit. Only
 * creatures a player's sheet has a use for are in it (wild shapes, familiars,
 * mounts, summons), so it's a few from each book, never the whole book.
 *
 * When the commit moves, count again: each book starts at a comment line naming
 * its file, and each monster is a `CreatureList["…"] =` line under it.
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
