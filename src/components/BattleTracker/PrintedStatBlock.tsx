/**
 * The rest of a monster's printed stat block, laid out like the printed page:
 * the details line, then traits, actions, bonus actions, reactions and
 * legendary actions. The live numbers (AC, HP, abilities) stay above it in
 * MonsterStatBlockHover. Recharge actions carry their die (see MonsterLimits).
 */
import type { Combatant } from '../../types/index';
import type { StatBlock, StatEntry } from '../../utils/statBlocks';
import { LEGENDARY_ACTIONS } from '../../utils/statBlocks';
import { RechargeDie } from './MonsterLimits';
import type { UpdateCombatant } from './useCombatantEdits';

const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Line({ label, value }: { label: string; value?: string | string[] }) {
  if (!value || (Array.isArray(value) && !value.length)) return null;
  return (
    <p className="printedLine">
      <b>{label}</b> {Array.isArray(value) ? value.join('; ') : value}
    </p>
  );
}

function Entries({
  title,
  intro,
  entries,
  combatant,
  updateCombatant,
}: {
  title?: string;
  intro?: string;
  entries?: StatEntry[];
  combatant?: Combatant;
  updateCombatant: UpdateCombatant;
}) {
  if (!entries?.length) return null;
  return (
    <section className="printedSection">
      {title && <h4>{title}</h4>}
      {intro && <p className="printedIntro">{intro}</p>}
      {entries.map((e) => (
        <p key={e.n} className="printedEntry">
          <b>
            <i>{e.n}</i>
            {e.u ? ` (${e.u}/Day)` : ''}
            {e.rest && !e.u ? ' (Recharges after a Rest)' : ''}.
          </b>{' '}
          {combatant && e.r ? (
            <RechargeDie combatant={combatant} action={e} updateCombatant={updateCombatant} />
          ) : null}
          {e.d}
        </p>
      ))}
    </section>
  );
}

export function PrintedStatBlock({
  block,
  combatant,
  updateCombatant,
}: {
  block: StatBlock;
  /** The monster in the fight, for its recharge dice; absent when it isn't fighting. */
  combatant?: Combatant;
  updateCombatant: UpdateCombatant;
}) {
  return (
    <div className="printedStatBlock">
      <p className="printedKind">
        <i>
          {[`${block.size} ${block.type}`, block.alignment].filter(Boolean).join(', ')}
        </i>
      </p>
      <div className="printedDetails">
        <Line label="Armor" value={block.ac} />
        <Line label="Speed" value={block.speed} />
        <Line label="Saving Throws" value={block.saves} />
        <Line label="Skills" value={block.skills} />
        <Line label="Damage Vulnerabilities" value={block.vuln?.map(capFirst)} />
        <Line label="Damage Resistances" value={block.resist?.map(capFirst)} />
        <Line label="Damage Immunities" value={block.immune?.map(capFirst)} />
        <Line label="Condition Immunities" value={block.condImmune?.join(', ')} />
        <Line label="Senses" value={block.senses} />
        <Line label="Languages" value={block.languages} />
        <Line label="Challenge" value={`${block.cr}${block.xp ? ` (${block.xp.toLocaleString()} XP)` : ''}`} />
      </div>
      <Entries entries={block.traits} combatant={combatant} updateCombatant={updateCombatant} />
      <Entries title="Actions" entries={block.actions} combatant={combatant} updateCombatant={updateCombatant} />
      <Entries title="Bonus Actions" entries={block.bonus} combatant={combatant} updateCombatant={updateCombatant} />
      <Entries title="Reactions" entries={block.reactions} combatant={combatant} updateCombatant={updateCombatant} />
      <Entries
        title="Legendary Actions"
        intro={`It can take ${LEGENDARY_ACTIONS} legendary actions, one at a time at the end of another creature's turn, and regains them at the start of its own turn.`}
        entries={block.legendary}
        combatant={combatant}
        updateCombatant={updateCombatant}
      />
      <p className="printedCredit">
        {block.credit ? (
          <>
            {block.credit}.{' '}
            <a href="/monster-licenses.html" target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
              License
            </a>
          </>
        ) : block.from ? (
          `From ${block.from}, added by you`
        ) : (
          'From the SRD, CC BY 4.0'
        )}
      </p>
    </div>
  );
}
