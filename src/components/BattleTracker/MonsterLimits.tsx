/**
 * A monster's printed limits, marked like pencil ticks on a printed stat block:
 * legendary action pips (they come back when its own turn starts, see
 * passTurn), Legendary Resistance pips (per day), and a small die for each
 * action with a recharge. Shown on the combatant row and in the stat panel.
 */
import type { Combatant } from '../../types/index';
import { useCombat } from './CombatContext';
import { LEGENDARY_ACTIONS, rechargeActions, type StatBlock, type StatEntry } from '../../utils/statBlocks';
import type { UpdateCombatant } from './useCombatantEdits';

const rechargeLabel = (r: number) => (r >= 6 ? '6' : `${r}–6`);

/** A row of pips: filled for each one left. Clicking a filled one spends it; an empty one gives it back. */
function Pips({
  label,
  total,
  used,
  onChange,
  className,
}: {
  label: string;
  total: number;
  used: number;
  onChange: (used: number) => void;
  className: string;
}) {
  const left = Math.max(0, total - used);
  return (
    <span className={`limitPips ${className}`} role="group" aria-label={`${label}: ${left} of ${total} left`}>
      {Array.from({ length: total }, (_, i) => {
        const full = i < left;
        return (
          <button
            key={i}
            type="button"
            className={`limitPip${full ? ' isFull' : ''}`}
            title={full ? `${label}: ${left} of ${total} left. Click to spend one.` : `${label}: click to give one back`}
            aria-label={full ? `Spend a ${label.toLowerCase()}` : `Give back a ${label.toLowerCase()}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(full ? used + 1 : Math.max(0, used - 1));
            }}
          />
        );
      })}
    </span>
  );
}

/**
 * One recharge action's die. Ready: click to mark it used. Used: click to roll
 * a d6 for it (at the start of the monster's turn) and the log says how it went.
 */
export function RechargeDie({
  combatant,
  action,
  updateCombatant,
  withName = false,
}: {
  combatant: Combatant;
  action: StatEntry;
  updateCombatant: UpdateCombatant;
  withName?: boolean;
}) {
  const { logEvent } = useCombat();
  const spent = combatant.spent ?? [];
  const isSpent = spent.includes(action.n);
  const need = rechargeLabel(action.r ?? 6);

  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isSpent) {
      updateCombatant(combatant.id, 'spent', [...spent, action.n]);
      return;
    }
    const roll = 1 + Math.floor(Math.random() * 6);
    logEvent('recharge', combatant.name, { amount: roll, from: action.r ?? 6, detail: action.n });
    if (roll >= (action.r ?? 6)) updateCombatant(combatant.id, 'spent', spent.filter((n) => n !== action.n));
  };

  return (
    <button
      type="button"
      className={`rechargeDie${isSpent ? ' isSpent' : ''}`}
      title={
        isSpent
          ? `${action.n} is used. Click to roll for it (recharges on ${need}).`
          : `${action.n}: recharge ${need}. Click when it's used.`
      }
      aria-label={isSpent ? `Roll to recharge ${action.n}` : `Mark ${action.n} used`}
      onClick={onClick}
    >
      <span className="rechargeDieFace" aria-hidden="true">{need}</span>
      {withName && <span className="rechargeDieName">{action.n}</span>}
    </button>
  );
}

/** The pips and dice for one monster, or nothing for a monster with none. */
export function MonsterLimits({
  combatant,
  block,
  updateCombatant,
}: {
  combatant: Combatant;
  block: StatBlock | null;
  updateCombatant: UpdateCombatant;
}) {
  if (!block) return null;
  const recharges = rechargeActions(block);
  const legendary = block.legendary?.length ? LEGENDARY_ACTIONS : 0;
  const resist = block.legendaryResist ?? 0;
  if (!legendary && !resist && !recharges.length) return null;

  return (
    <span className="monsterLimits">
      {legendary > 0 && (
        <Pips
          label="Legendary action"
          className="isLegendary"
          total={legendary}
          used={combatant.legendaryUsed ?? 0}
          onChange={(n) => updateCombatant(combatant.id, 'legendaryUsed', n)}
        />
      )}
      {resist > 0 && (
        <Pips
          label="Legendary Resistance"
          className="isResistance"
          total={resist}
          used={combatant.resistUsed ?? 0}
          onChange={(n) => updateCombatant(combatant.id, 'resistUsed', n)}
        />
      )}
      {recharges.map((a) => (
        <RechargeDie key={a.n} combatant={combatant} action={a} updateCombatant={updateCombatant} />
      ))}
    </span>
  );
}
