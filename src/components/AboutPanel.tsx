import KeyA from "../assets/draftsvgs_v2/key_a.svg";
import KeyS from "../assets/draftsvgs_v2/key_s.svg";
import KeyD from "../assets/draftsvgs_v2/key_d.svg";
import KeyW from "../assets/draftsvgs_v2/key_w.svg";
import KeyE from "../assets/draftsvgs_v2/key_e.svg";
import KeyR from "../assets/draftsvgs_v2/key_r.svg";
import KeyX from "../assets/draftsvgs_v2/key_x.svg";
import { APP_VERSION } from "../utils/version";
import { BUILD_ID } from "../utils/errorReport";

interface AboutPanelProps {
  onClose: () => void;
}

/* The shortcuts were seven near-identical <p> tags with the key and its
   description run together. As data they lay out as a proper two-column list,
   which is what a key/meaning pair is. */
const SHORTCUTS: { art: string; key: string; does: string }[] = [
  { art: KeyA, key: "A", does: "Check or uncheck the current combatant's Action" },
  { art: KeyS, key: "S", does: "Check or uncheck their Bonus action" },
  { art: KeyD, key: "D", does: "Check or uncheck their Movement" },
  { art: KeyW, key: "W", does: "Open or close the Hero Manager" },
  { art: KeyE, key: "E", does: "Open or close the Monster Manager" },
  { art: KeyR, key: "R", does: "Open or close the Battle Manager" },
  { art: KeyX, key: "X", does: "Close an open stat block" },
];

/* Set like the credits page of a rulebook: the people who built it on one
   centered line, the people who helped it along on the next. */
const CREDITS: { role: string; name: string; href?: string }[][] = [
  [
    { role: "Created by", name: "DM Dave" },
    { role: "Additional code", name: "Jason Peterson", href: "https://madmilliner.github.io/jasonPeterson/" },
    { role: "Art", name: "Aether Ilo — Emily", href: "https://bio.site/aetherillo" },
  ],
  [
    { role: "QA", name: "Danny Cullen, Jayme Andrews, Zach Dender, Morrison Keddie" },
    { role: "Special thanks", name: "Wolf Harrington" },
  ],
];

export default function AboutPanel({ onClose }: AboutPanelProps) {
  return (
    <div id="about" role="dialog" aria-modal="true" aria-label="About and instructions">
      <button id="aboutCloseButton" onClick={onClose} aria-label="Close">
        X
      </button>

      <h2>About the Tracker</h2>

      <div id="aboutGrid">
        <section id="instructions">
          <h3>How it works</h3>
          <ul>
            <li>
              Pick your edition — 5e 2014 or 2024 — with the rules switch in Options. It sets
              concentration checks, condition wording, and which monsters the Monster Manager offers.
            </li>
            <li>
              More monsters… in the Monster Manager adds the ones from books you have, or from your own
              spreadsheet or file.
            </li>
            <li>Monsters leave the Manager when they join the fray, so the roster is what is left in reserve.</li>
            <li>
              Concentration and death-save reminders appear on their own once the matching condition
              is marked. Turn the reminders and the turn timer off in Options.
            </li>
            <li>Click a combatant&apos;s name for their stat block; click their HP to deal damage or heal.</li>
            <li>Patreon members get the Battle Manager: save battles, and export or import everything.</li>
          </ul>
        </section>

        <section id="shortcuts">
          <h3>Keyboard Shortcuts</h3>
          <dl>
            {SHORTCUTS.map(({ art, key, does }) => (
              <div className="shortcutRow" key={key}>
                <dt>
                  <img src={art} alt={`${key} key`} className="keyShortcut" />
                </dt>
                <dd>{does}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section id="credits">
        <h3>Who made this</h3>
        {CREDITS.map((row, i) => (
          <dl className="creditRow" key={i}>
            {row.map(({ role, name, href }) => (
              <div className="credit" key={role}>
                <dt>{role}</dt>
                <dd>
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer">
                      {name}
                    </a>
                  ) : (
                    name
                  )}
                </dd>
              </div>
            ))}
          </dl>
        ))}
      </section>

      <footer className="aboutFoot">
        {/* The credit the SRD's CC BY 4.0 license asks for, and a plain word
            that this is nobody's official product. */}
        <p className="aboutLegal">
          BattleTracker is independent and isn&apos;t affiliated with or endorsed by
          Wizards of the Coast. It includes material from the{" "}
          <a href="https://dnd.wizards.com/resources/systems-reference-document" target="_blank" rel="noreferrer">
            System Reference Document 5.1
          </a>{" "}
          and{" "}
          <a href="https://www.dndbeyond.com/srd" target="_blank" rel="noreferrer">
            5.2
          </a>{" "}
          by Wizards of the Coast LLC (the monster stat blocks come from these), licensed under{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/legalcode" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
          . The books in the Monster Manager&apos;s More Monsters are third-party content: add-ons for{" "}
          <a href="https://www.flapkan.com/mpmb/charsheets" target="_blank" rel="noreferrer">
            MorePurpleMoreBetter&apos;s Character Record Sheet
          </a>{" "}
          that its community keeps on GitHub, and openly licensed books from Kobold Press, EN Publishing and Green Ronin,
          kept as data by{" "}
          <a href="https://open5e.com" target="_blank" rel="noreferrer">
            Open5e
          </a>
          . See{" "}
          <a href="/monster-licenses.html" target="_blank" rel="noreferrer">
            their licenses and credits
          </a>
          .
        </p>
        {/* The release, and the exact build: the same id a crash card prints,
            so a bug report can quote both. */}
        <p className="aboutVersion">
          Version {APP_VERSION}
          <span className="aboutBuild"> · build {BUILD_ID}</span>
        </p>
      </footer>
    </div>
  );
}
