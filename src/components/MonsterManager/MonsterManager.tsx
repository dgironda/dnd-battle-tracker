import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useMonsters } from "../../hooks/useMonsters";
import { Monster } from "../../types/Monster";
import { createUpdateMonster, createDeleteMonster, EditableCell } from "../../utils/Utils";
import { rankByName } from "../../utils/searchRank";
import { planMonsterNames, renumbered } from "../../utils/monsterNaming";
import { useGlobalContext } from "../../hooks/optionsContext";
import { useCombat } from "../BattleTracker/CombatContext";
import Icon from "../Icon";
import { AbilityStats } from "../AbilityStats";
import { checkboxStyle, checkboxVariant } from "../../utils/handArt";
import HeartIcon from "../../assets/draftsvgs_v2/icon_hp.svg";
import ShieldIcon from "../../assets/draftsvgs_v2/icon_shield.svg";
import { CopyToCampaignMenu } from "./CopyToCampaign";
import { otherCampaigns } from "../../utils/copyMonster";
import { bestiary } from "../../monsters/bestiary";
import { haveAsked, neverAsked, onShelfChange, shelfVersion, type Edition, type MonsterRow } from "../../monsters/shelf";
import { takeAsk, useAsked } from "../../monsters/ask";

/* On demand: it brings the reader for add-on scripts, which nothing else needs. */
const MoreMonsters = lazy(() => import("./MoreMonsters"));

interface MonsterManagerProps {
  onClose: () => void;
}

/** Adding more than this at once is a typo, not an encounter. */
const MAX_DUPLICATES = 50;
/** How many to add, from what's typed. Without an upper bound a stray "999999" locked the tab in the name-uniquing loop. */
const countFrom = (typed: string) => Math.min(Math.max(parseInt(typed, 10) || 1, 1), MAX_DUPLICATES);
/** Rendering every match of "a" meant ~1000 list items on one keystroke. */
const MAX_SUGGESTIONS = 20;

/** The edition's monsters, the DM's own additions included, and again whenever those change. */
function useBestiary(edition: Edition): MonsterRow[] {
  const shelf = useSyncExternalStore(onShelfChange, shelfVersion);
  const [monsters, setMonsters] = useState<MonsterRow[]>([]);
  useEffect(() => {
    let cancelled = false;
    bestiary(edition)
      .then((data) => {
        if (!cancelled) setMonsters(data);
      })
      .catch((err) => console.error("Could not load the bestiary:", err));
    return () => {
      cancelled = true;
    };
  }, [edition, shelf]);
  return monsters;
}

/** The window that adds books and files: up by itself the first time, then from the manager or by dmOS asking. */
function useMoreMonsters(): [shown: boolean, open: () => void, close: () => void] {
  const [shown, setShown] = useState(neverAsked);
  const open = useCallback(() => setShown(true), []);
  const close = useCallback(() => {
    haveAsked();
    setShown(false);
  }, []);
  useAsked(
    useCallback(() => {
      if (takeAsk()) setShown(true);
    }, []),
  );
  return [shown, open, close];
}

/** The way to the window that adds monsters, and a word when what's typed (`missing`) isn't one yet. */
function MoreAsk({ missing, onOpen }: { missing: boolean; onOpen: () => void }) {
  return (
    <span className="moreMonstersAsk" role="status">
      {missing && <>Not in the list yet. </>}
      <button type="button" className="moreMonstersOpen" onClick={onOpen}>
        More monsters…
      </button>
    </span>
  );
}

/** Whether something is typed that no monster is called, and that wasn't picked from the list. */
const isMissing = (typed: NewMonster, all: MonsterRow[]) =>
  typed.name.trim().length > 2 && typed.maxHp === 0 && all.length > 0 && rankByName(all, typed.name, (m) => m.name, 1).length === 0;

/** The suggestion the arrow keys light next, round and round; up from none is the last. */
const nextLit = (lit: number, step: 1 | -1, count: number): number => (lit < 0 && step < 0 ? count - 1 : (lit + step + count) % count);

/** A monster put out of the players' sight, or back in it: Invisible goes on and off with it. */
const hiddenOrShown = (m: Monster): Monster => ({
  ...m,
  hidden: !m.hidden,
  conditions: m.hidden ? m.conditions.filter((c) => c !== "Invisible") : [...new Set([...m.conditions, "Invisible"])],
});

type NewMonster = Omit<Monster, "id">;

const BLANK_MONSTER: NewMonster = {
  name: "",
  link: "",
  hp: 0,
  currHp: 0,
  maxHp: 0,
  ac: 0,
  str: 10,
  dex: 10,
  con: 10,
  int: 10,
  wis: 10,
  cha: 10,
  pp: 10,
  init: 0,
  hidden: false,
  // Monsters join a battle from the Monster Manager, so a freshly added one
  // is ready by default. It used to default to false, which is why newly
  // added monsters silently sat out the next battle.
  present: true,
  conditions: [],
};

/** The name box and the list under it: what's typed, what it could be, and which one the arrow keys have lit. */
function useMonsterSearch(monstersData: MonsterRow[]) {
  const [newMonster, setNewMonster] = useState<NewMonster>(BLANK_MONSTER);
  const [filteredSuggestions, setFilteredSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  /* The suggestion lit by the arrow keys (or the pointer), -1 for none. Enter
     adds that one. Before, Down did nothing and Enter added whatever had been
     typed ("Gobl") as a made-up monster with 0 HP and 0 AC. */
  const [highlighted, setHighlighted] = useState(-1);
  const closeSuggestions = () => {
    setShowSuggestions(false);
    setHighlighted(-1);
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setNewMonster({ ...newMonster, name: value });

    if (!value.trim()) {
      setFilteredSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    // Ranked, not just filtered — see searchRank.ts. Typing "skeleton" used to
    // put Skeleton ninth because the list was in file order and cut off at the
    // first 20 hits.
    const matches = rankByName(
      monstersData,
      value,
      (m) => m.name,
      MAX_SUGGESTIONS,
    ).map((m) => m.name);

    setFilteredSuggestions(matches);
    setShowSuggestions(matches.length > 0);
    setHighlighted(-1);
  };

  /** The bestiary monster a typed name is, whatever its capitals. */
  const inBestiaryAs = (typed: string) => monstersData.find((m) => m.name.toLowerCase() === typed.trim().toLowerCase());

  /** The bestiary monster called `name`, ready to add; null when there is none. */
  const fromBestiary = (name: string | undefined): NewMonster | null => {
    const selected = monstersData.find((m) => m.name === name);
    return selected ? { ...BLANK_MONSTER, ...selected, currHp: selected.hp, maxHp: selected.hp } : null;
  };

  const handleSelectSuggestion = (name: string) => {
    const picked = fromBestiary(name);
    if (picked) setNewMonster(picked);
    closeSuggestions();
  };

  /* What Enter adds: the lit suggestion; else, when the name typed is a
     bestiary monster's own (any case) and wasn't picked from the list, that
     monster with its stats; else the name as it stands (a made-up monster,
     or one already picked). */
  const monsterForEnter = (): NewMonster => {
    const lit = showSuggestions ? filteredSuggestions[highlighted] : undefined;
    const typed = newMonster.maxHp > 0 ? undefined : inBestiaryAs(newMonster.name)?.name;
    return fromBestiary(lit ?? typed) ?? newMonster;
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>, onEnter: (monster: NewMonster) => void) => {
    const count = filteredSuggestions.length;
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && count > 0) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setShowSuggestions(true);
      setHighlighted((h) => nextLit(h, step, count));
    } else if (event.key === "Escape" && showSuggestions) {
      // Closes the list only; a second Esc is for whatever holds the manager.
      event.preventDefault();
      event.stopPropagation();
      closeSuggestions();
    } else if (event.key === "Enter") {
      event.preventDefault();
      onEnter(monsterForEnter());
    }
  };

  const reset = () => {
    setNewMonster(BLANK_MONSTER);
    setFilteredSuggestions([]);
    closeSuggestions();
  };

  return { newMonster, filteredSuggestions, showSuggestions, highlighted, setHighlighted, handleNameChange, handleSelectSuggestion, handleKeyDown, reset };
}

/** The name box, with the monsters it could mean listed under it. */
function NameBox({ search, onEnter }: { search: ReturnType<typeof useMonsterSearch>; onEnter: (monster: NewMonster) => void }) {
  const { newMonster, filteredSuggestions, showSuggestions, highlighted } = search;
  return (
    <div className="nameInputWrapper">
      <input
        id="monsterNameInput"
        type="text"
        placeholder="Search"
        value={newMonster.name}
        onKeyDown={(e) => search.handleKeyDown(e, onEnter)}
        onChange={search.handleNameChange}
        autoComplete="off"
        role="combobox"
        aria-expanded={showSuggestions}
        aria-controls="monsterSuggestions"
        aria-autocomplete="list"
        aria-activedescendant={showSuggestions && highlighted >= 0 ? `monsterSuggestion-${highlighted}` : undefined}
      />
      {showSuggestions && (
        <ul className="suggestion-list" id="monsterSuggestions" role="listbox">
          {filteredSuggestions.map((s, i) => (
            <li
              key={s}
              id={`monsterSuggestion-${i}`}
              role="option"
              aria-selected={i === highlighted}
              onClick={() => search.handleSelectSuggestion(s)}
              onMouseEnter={() => search.setHighlighted(i)}
              className={i === highlighted ? "filteredSuggestions isHighlighted" : "filteredSuggestions"}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const MonsterManager: React.FC<MonsterManagerProps> = ({ onClose }) => {
  const { monsters, setMonsters } = useMonsters();
  const { settings } = useGlobalContext();
  const { addMonsterToCombat, combatants } = useCombat();
  /* The same test the tracker itself uses for "a battle is running" —
     combatants exist (battleStage in BattleTracker). Before that there is no
     fight to join, and a live "Join the Fray" button said otherwise. */
  const battleRunning = combatants.length > 0;

  /* "Copy to campaign…", open on one monster: right-click its row or press
     its copy button. Offered only when there is another campaign to copy to. */
  const [copyMenu, setCopyMenu] = useState<{ monster: Monster; at: { x: number; y: number } } | null>(null);
  const canCopy = useMemo(() => otherCampaigns().length > 0, []);

  const edition: Edition = settings.version === "twentyTwentyFour" ? "2024" : "2014";
  const monstersData = useBestiary(edition);
  const [showMore, openMore, closeMore] = useMoreMonsters();

  const search = useMonsterSearch(monstersData);
  const [duplicateCount, setDuplicateCount] = useState(1);
  const [editingField, setEditingField] = useState<string | null>(null);

  const addMonsters = (count: number, monster: NewMonster = search.newMonster) => {
    const baseName = monster.name.trim();
    if (!baseName) return;

    const howMany = Math.min(Math.max(count, 1), MAX_DUPLICATES);

    // See monsterNaming.ts: adding a second Goblin renumbers the first one, so
    // the pair reads "Goblin 1" and "Goblin 2".
    const plan = planMonsterNames(monsters.map((m) => m.name), baseName, howMany);

    const newMonsters: Monster[] = plan.newNames.map((name) => ({
      ...monster,
      id: crypto.randomUUID(),
      name,
    }));

    setMonsters((prev) => [...renumbered(prev, plan), ...newMonsters]);
    search.reset();
    setDuplicateCount(1);
  };

  const toggleHidden = (id: string) => setMonsters(monsters.map((m) => (m.id === id ? hiddenOrShown(m) : m)));

  const updateMonster = createUpdateMonster(setMonsters);
  const deleteMonster = createDeleteMonster(monsters, setMonsters);

  return (
    <div id="monsterAddManage">
      <button className="saveClose" id="mmSaveCloseButton" onClick={onClose}>X</button>
      <div className="monster-content">
      <h2>Monster Manager</h2>

      

        <div id="addMonsterOuter">
      <NameBox search={search} onEnter={(monster) => addMonsters(duplicateCount, monster)} />

      {/* One button, and a count beside it reading "Add Monster x 3". There
          used to be a second "Add Monsters" button here doing the same job
          with a different number, which is two controls for one decision. */}
      <div className="addMonsterRow">
        <button id="addNewMonsterButton" onClick={() => addMonsters(duplicateCount)}>
          Add Monster
        </button>
        <label className="addMonsterCount">
          <span className="addMonsterTimes" aria-hidden="true">&times;</span>
          <input
            type="number"
            min="1"
            max={MAX_DUPLICATES}
            value={duplicateCount}
            onChange={(e) => setDuplicateCount(countFrom(e.target.value))}
            aria-label="How many to add"
          />
        </label>
        <MoreAsk missing={isMissing(search.newMonster, monstersData)} onOpen={openMore} />
      </div>
    </div>
    

      <div className="managerTableScroll">
      <table id="monsterManagerTable">
        <thead>
          <tr id="monsterManagerHeader">
            {/* Short labels: "Ready For Next Battle" wrapped to four lines and
                made the header taller than a monster's whole entry. The full
                wording stays as the tooltip. */}
            <th>Name</th>
            <th>HP</th>
            <th>AC</th>
            <th title="Hidden from the party">Hiding</th>
            <th title="Ticked monsters join the next battle">Ready</th>
            <th><span className="visuallyHidden">Actions</span></th>
          </tr>
        </thead>
        <tbody className="monsterTableBody">
          {monsters.map((m) => (
            <React.Fragment key={m.id}>
              <tr
                className="monsterManagerMonster"
                onContextMenu={
                  canCopy
                    ? (e) => {
                        e.preventDefault();
                        setCopyMenu({ monster: m, at: { x: e.clientX, y: e.clientY } });
                      }
                    : undefined
                }
              >
                <td>
                  {/* The manager draws no pencil (fixes/monster-manager.css),
                      so a blank name needs something of its own to click. */}
                  <EditableCell entity={m} field="name" type="text" editingField={editingField} setEditingField={setEditingField} updateEntity={updateMonster}>
                    <span className="managerBlank">Unnamed</span>
                  </EditableCell>
                </td>
                {/* The heart and the shield say which number is which without
                    a trip back up to the header row. */}
                <td>
                  <EditableCell entity={m} field="hp" type="number" editingField={editingField} setEditingField={setEditingField} updateEntity={updateMonster} icon={HeartIcon} />
                </td>
                <td>
                  <EditableCell entity={m} field="ac" type="number" editingField={editingField} setEditingField={setEditingField} updateEntity={updateMonster} icon={ShieldIcon} />
                </td>
                {/* Both booleans use the tracker's drawn box and tick, as the
                    Hero Manager's "Ready?" does. Pinned to a tick: a cross
                    against either of these would read as its opposite. */}
                {/* An eye rather than a box: open when the monster is in plain
                    sight, shut when it is hidden. Still a real checkbox, so it
                    is reachable by keyboard and reads as a toggle. */}
                <td className="managerCheckCell">
                  <label className="hidingToggle">
                    <input
                      type="checkbox"
                      checked={!!m.hidden}
                      onChange={() => toggleHidden(m.id)}
                      aria-label={`${m.name} is hidden from the party`}
                    />
                  </label>
                </td>
                <td className={`managerCheckCell ${checkboxVariant(m.id, "present", "Check")}`}>
                  <label className="managerCheck" style={checkboxStyle(m.id, "present")}>
                    <input
                      type="checkbox"
                      checked={!!m.present}
                      onChange={() => updateMonster(m.id, "present", !m.present)}
                      aria-label={`${m.name} is ready for the next battle`}
                    />
                    <span className="tickMark" aria-hidden="true" />
                  </label>
                </td>
                <td className="monsterActions">
                  {/* Only once a battle is running — hidden rather than
                      disabled, because a greyed button still reads as
                      something you could click. */}
                  {battleRunning && (
                    <button
                      className="buttonJoinFray"
                      onClick={async () => { await addMonsterToCombat(m); deleteMonster(m.id, true); }}
                    >
                      Join the Fray
                    </button>
                  )}
                  {canCopy && (
                    <button
                      type="button"
                      className="buttonCopyMonster"
                      title="Copy to campaign…"
                      aria-label={`Copy ${m.name} to another campaign`}
                      onClick={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        setCopyMenu({ monster: m, at: { x: r.left, y: r.bottom + 4 } });
                      }}
                    >
                      <Icon name="copy" color="currentColor" size={22} />
                    </button>
                  )}
                  <button
                    className="buttonDelete"
                    onClick={() => deleteMonster(m.id)}
                    aria-label={`Delete ${m.name}`}
                  >
                    <Icon name="delete" color="currentColor" size={24} />
                  </button>
                </td>
              </tr>
              <tr className="statsRow">
                <td colSpan={6}>
                  <AbilityStats
                    entity={m}
                    editingField={editingField}
                    setEditingField={setEditingField}
                    updateEntity={updateMonster}
                  />
                </td>
              </tr>
            </React.Fragment>
          ))}
          {monsters.length === 0 && (
            <tr className="monsterRosterEmpty">
              <td colSpan={6}>No monsters yet, try adding one.</td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
      {copyMenu && (
        <CopyToCampaignMenu monster={copyMenu.monster} at={copyMenu.at} onClose={() => setCopyMenu(null)} />
      )}
      {showMore && (
        <Suspense fallback={null}>
          <MoreMonsters edition={edition} onClose={closeMore} />
        </Suspense>
      )}
      </div>
    </div>
  );
};

export default MonsterManager;
