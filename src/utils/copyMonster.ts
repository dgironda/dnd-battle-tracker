/**
 * Copying a monster into another campaign's library ("Copy to campaign…" in
 * the Monster Manager, components/MonsterManager/CopyToCampaign.tsx).
 */
import type { Monster } from '../types/index';
import { currentCampaignId, getCampaignMonsters, knownCampaigns, storeCampaignMonsters } from './LocalStorage';
import { planMonsterNames } from './monsterNaming';

/** The campaigns a monster could be copied to: every one but this. */
export function otherCampaigns() {
  const here = currentCampaignId();
  return knownCampaigns().filter((c) => c.id !== here);
}

/** Copy into `campaignId`'s library, numbered as adding it there would number it. Returns the name it got. */
export function copyMonsterTo(monster: Monster, campaignId: string): string {
  const library = getCampaignMonsters(campaignId);
  const plan = planMonsterNames(library.map((m) => m.name), monster.name.replace(/\s+\d+$/, ''), 1);
  const renamed = library.map((m) =>
    plan.renameFrom !== null && m.name === plan.renameFrom ? { ...m, name: plan.renameTo as string } : m,
  );
  const name = plan.newNames[0];
  storeCampaignMonsters(campaignId, [
    ...renamed,
    { ...monster, id: crypto.randomUUID(), name, currHp: monster.maxHp ?? monster.hp, conditions: [] },
  ]);
  return name;
}

