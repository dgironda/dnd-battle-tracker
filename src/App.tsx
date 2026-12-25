import { Fragment, lazy, Suspense, useCallback, useState, useEffect, type ReactNode } from "react";
import BattleTracker from "./components/BattleTracker/BattleTracker";
import { CombatProvider } from "./components/BattleTracker/CombatContext";
import { RosterProvider } from "./hooks/rosterContext";
import PatreonOverlay from "./components/PatreonOverlay";
import { DEVMODE, TOUR_ENABLED } from "./utils/devmode";
import { DISCORD_URL } from "./utils/links";
import { isEscapeToClose, isShortcut } from "./utils/shortcuts";
import AdSlot from "./components/AdSlot";
import { useGlobalContext } from "./hooks/optionsContext";
import monsterShareURL from "./utils/monsterShareURL";
import { startTour } from "./components/Tour";
import { DialogHost } from "./utils/notify";
import ErrorBoundary from "./components/ErrorBoundary";
import GlobalErrorNotice from "./components/GlobalErrorNotice";
import { clearCrashCount } from "./utils/crashRecovery";
import { registerContext, track } from "./utils/telemetry";
import { beginPatreonSignIn } from "./utils/patreonSession";
import { useSupporter } from "./hooks/useSupporter";
import ConsentBanner from "./components/ConsentBanner";
import PrivacyPolicy from "./components/PrivacyPolicy";
import BTLogo from "./assets/draftsvgs_v2/logo.svg";
import Backdrop from "./utils/backdrop";
import { inDmos } from "./utils/dmos";
import { useAsked } from "./monsters/ask";

const HeroManager = lazy(() => import("./components/HeroManager/HeroManager"));
const MonsterManager = lazy(() => import("./components/MonsterManager/MonsterManager"));
const BattleManager = lazy(() => import("./components/BattleManager/BattleManager"));
const AboutPanel = lazy(() => import("./components/AboutPanel"));
const OptionsPanel = lazy(() => import("./components/OptionsPanel"));

const ENABLE_PATREON = !DEVMODE;

type PanelName = "hero" | "monster" | "battle" | "about" | "options";

/**
 * The header buttons carry their label in a background image, so each one needs
 * an explicit accessible name — without it a screen reader announces "button"
 * and voice control has nothing to match on.
 */
const PANEL_BUTTONS: {
  panel: PanelName;
  id: string;
  label: string;
  title: string;
  /* The keyboard shortcut, shown on the button the way v.0.3.1 did — the SVG
     art carries the name but had no room for the hint, so it was lost. */
  key?: string;
  /* Kept in a dmOS window. dmOS has its own of the others (Hero Manager,
     Bestiary and the rest), so there the rail is down to this one. */
  inDmos?: true;
}[] = [
  { panel: "about", id: "aboutButton", label: "About and instructions", title: "Instructions and credits" },
  { panel: "hero", id: "heroManagerButton", label: "Hero Manager", title: "Add, Update, and Delete Heroes", key: "w" },
  { panel: "monster", id: "monsterManagerButton", label: "Monster Manager", title: "Add, Update, and Delete Monsters", key: "e" },
  { panel: "battle", id: "battleManagerButton", label: "Battle Manager", title: "Save and Load Battles", key: "r" },
  { panel: "options", id: "optionsButton", label: "Options", title: "Options and settings", inDmos: true },
];

/** Whether a rail button shows: all of them, but in dmOS only the ones kept there. */
const inRail = (keptInDmos: true | undefined, insideDmos: boolean) => !insideDmos || keptInDmos === true;

/** One of the rail's buttons, whose label is the artwork it carries. */
function PanelButton({
  id,
  label,
  title,
  shortcut,
  open,
  onClick,
}: {
  id: string;
  label: string;
  title: string;
  shortcut?: string;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      id={id}
      className="panelButton"
      title={shortcut ? `${title} (${shortcut})` : title}
      aria-label={open ? `Close ${label}` : label}
      aria-expanded={open}
      onClick={onClick}
    >
      {shortcut && (
        /* The letter is drawn art (key_*.svg); the character stays
           in the DOM as the alt text the image replaces. */
        <span className="panelButtonKey" data-key={shortcut} aria-hidden="true">
          {shortcut}
        </span>
      )}
    </button>
  );
}

/** The foot of the rail: the Patreon note, or thanks for supporting, and the ad tower. */
function RailFoot({ isSupporter, onSupport }: { isSupporter: boolean; onSupport: () => void }) {
  return (
    <>
      <div id="patreonLink">
        {!isSupporter ? (
          <button onClick={onSupport}>Support us on Patreon!</button>
        ) : (
          <div>
            <p>✅ Thank you for your support!</p>{" "}
            <p>
              Don&apos;t forget to join our{" "}
              <a href={DISCORD_URL} target="_blank" rel="noreferrer">
                Discord Community
              </a>
              .
            </p>
          </div>
        )}
      </div>

      <AdSlot slot="tower" isSupporter={isSupporter} onSupport={onSupport} />
    </>
  );
}

function App() {
  const [openPanel, setOpenPanel] = useState<PanelName | null>(null);
  /* Portrait only, and it has no effect anywhere else: the button is
     `display: none` outside the card layout. The collapse itself is pure CSS —
     `#page:has(#mastheadToggle[aria-expanded="false"])` — so this state does
     not have to be threaded up to #page, which is rendered in main.tsx. */
  const [mastheadOpen, setMastheadOpen] = useState(true);
  /* In a dmOS window the rail is down to the gear: no logo, no managers, no
     support note or ad. The managers' panels still open from their keys (W, E
     and R), which keeps the Battle Manager in reach; dmOS has nothing for
     saving and loading battles. See also fixes/in-dmos.css. */
  const [insideDmos] = useState(inDmos);
  const { settings } = useGlobalContext();
  const handleClosePanel = () => setOpenPanel(null);
  const [isPortrait, setIsPortrait] = useState(window.matchMedia("(orientation: portrait)").matches);

  /* Memoised on `openPanel` because it now reads it: the keyboard shortcuts
     effect below closes over this, and a stale copy would report a panel as
     opened every time its key was pressed, including to close it. */
  const togglePanel = useCallback(
    (panel: PanelName) => {
      /* Outside the updater, not inside it: StrictMode runs updaters twice and
         every event would be counted twice. Opening only — a close says nothing
         about what the panel is worth. */
      if (openPanel !== panel) track("panel_opened", { panel });
      setOpenPanel((prev) => (prev === panel ? null : panel));
    },
    [openPanel]
  );

  /* dmOS's "Get more monsters": its window is in the Monster Manager. */
  useAsked(useCallback(() => setOpenPanel("monster"), []));

  useEffect(() => {
    monsterShareURL.loadMonstersFromURL();
  }, []);

  /* Getting this far means the app drew itself, so whatever crashed a previous
     load is not crashing this one. Forgetting the count keeps the "clear the
     current fight" escape hatch out of sight until reloading really has stopped
     helping. */
  useEffect(() => {
    clearCrashCount();
  }, []);

  /* Registered as super properties rather than sent per event, so "does anyone
     actually run a fight from a phone?" can be asked of every other event and
     not just its own. Re-registered when the paper changes, which is rare. */
  useEffect(() => {
    registerContext({
      orientation: isPortrait ? "portrait" : "landscape",
      wallpaper: settings.wallpaper,
      paper_style: settings.paperStyle,
      theme: settings.theme,
    });
  }, [isPortrait, settings.wallpaper, settings.paperStyle, settings.theme]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(orientation: portrait)");
    const handler = (e: MediaQueryListEvent) => setIsPortrait(e.matches);
    mediaQuery.addEventListener("change", handler);
    return () => mediaQuery.removeEventListener("change", handler);
  }, []);

  // Manager Keyboard shortcuts
  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (isEscapeToClose(e)) {
        setOpenPanel(null);
        return;
      }
      if (!isShortcut(e)) return;

      switch (e.key.toLowerCase()) {
        case "w":
          togglePanel("hero");
          break;
        case "e":
          togglePanel("monster");
          break;
        case "r":
          togglePanel("battle");
          break;
      }
    };

    window.addEventListener("keydown", handleKeyPress);
    return () => {
      window.removeEventListener("keydown", handleKeyPress);
    };
  }, [togglePanel]);

  /* Supporter status, from the server — see hooks/useSupporter. */
  const { isSupporter, gateAvailable, signedIn, inviteVisible, closeInvite, signOut } =
    useSupporter(ENABLE_PATREON);

  /* Its own state rather than a PANEL_BUTTONS entry: those each add a button to
     the masthead grid, and this belongs in the footer beside the copyright. */
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [battleOverlayVisible, setBattleOverlayVisible] = useState(false);
  /* Raised by the Options panel when a locked wallpaper is picked. Its own
     state rather than the battle one, because dismissing it should leave
     Options open — the battle prompt closes the panel behind it. */
  const [lockedOverlayVisible, setLockedOverlayVisible] = useState(false);

  useEffect(() => {
    if (openPanel === "battle" && !isSupporter && ENABLE_PATREON) {
      setBattleOverlayVisible(true);
    }
  }, [openPanel, isSupporter]);

  const handlePatreonLogin = () => {
    track("supporter_prompt_clicked", { reason: "header" });
    beginPatreonSignIn();
  };

  const panelContent: Record<PanelName, ReactNode> = {
    about: <AboutPanel onClose={handleClosePanel} />,
    hero: <HeroManager onClose={handleClosePanel} />,
    monster: <MonsterManager onClose={handleClosePanel} />,
    battle: <BattleManager onClose={handleClosePanel} />,
    options: (
      <OptionsPanel
        onClose={handleClosePanel}
        isSupporter={isSupporter}
        onLockedPick={() => setLockedOverlayVisible(true)}
        onPatreonSignOut={ENABLE_PATREON && signedIn ? signOut : undefined}
      />
    ),
  };

  return (
    <>
      {/* The title, description and link-preview tags are static, in
          index.html. Set from here, they never reached search engines' first
          pass or the link previews in Discord and Reddit, which don't run
          JavaScript. Security headers are in public/_headers. */}
      <RosterProvider>
        <CombatProvider>
          {inviteVisible && <PatreonOverlay reason="first_visit" onClose={closeInvite} />}

          {battleOverlayVisible && (
            <PatreonOverlay
              reason="battle_manager"
              onClose={() => {
                setBattleOverlayVisible(false);
                setOpenPanel(null);
              }}
            />
          )}

          {lockedOverlayVisible && (
            <PatreonOverlay
              reason="locked_wallpaper"
              onClose={() => setLockedOverlayVisible(false)}
            />
          )}

          <div id="header">
            {!insideDmos && <img id="logo" src={BTLogo} alt="BattleTracker" />}

            {/* Folds the masthead away — logo, the four managers, the support
                note, Start the Battle, Edit Battle and the log — so the roster
                gets the whole screen mid-fight. The round and the timer stay:
                those are what you are reading while it is folded. */}
            <button
              type="button"
              id="mastheadToggle"
              aria-expanded={mastheadOpen}
              aria-label={mastheadOpen ? "Hide the menu" : "Show the menu"}
              title={mastheadOpen ? "Hide the menu" : "Show the menu"}
              onClick={() => setMastheadOpen((open) => !open)}
            >
              <span aria-hidden="true" />
              <span aria-hidden="true" />
              <span aria-hidden="true" />
            </button>

            <Backdrop isOpen={openPanel !== null} onClick={handleClosePanel} />

            {PANEL_BUTTONS.map(({ panel, id, label, title, key, inDmos: keptInDmos }) => (
              <Fragment key={panel}>
                {inRail(keptInDmos, insideDmos) && (
                  <PanelButton
                    id={id}
                    label={label}
                    title={title}
                    shortcut={key}
                    open={openPanel === panel}
                    onClick={() => togglePanel(panel)}
                  />
                )}
                {openPanel === panel && (
                  /* One panel throwing should cost that panel, not the fight
                     behind it — so each gets its own boundary, named after the
                     button that opened it. */
                  <ErrorBoundary variant="panel" label={label} onClose={handleClosePanel}>
                    <Suspense fallback={null}>{panelContent[panel]}</Suspense>
                  </ErrorBoundary>
                )}
              </Fragment>
            ))}

            {/* The tour is switched off and unreachable, but kept whole so it
                can be picked back up: `startTour` still exists, <Tour /> is
                still mounted in main.tsx, and the `tourReady` setting is still
                stored. Re-enabling it is deleting TOUR_ENABLED and this guard.
                See also the Options panel, where its toggle is hidden. */}
            {TOUR_ENABLED && settings.tourReady && !isPortrait && (
              <button
                id="buttonStartTour"
                onClick={() => {
                  void startTour();
                  handleClosePanel();
                }}
              >
                Start Tour
              </button>
            )}

            {!insideDmos && <RailFoot isSupporter={isSupporter} onSupport={handlePatreonLogin} />}
          </div>

          <AdSlot slot="banner" isSupporter={isSupporter} onSupport={handlePatreonLogin} />

          {/* The roster is the app, but it is not the whole page: keeping the
              masthead alive means a crash here can still be answered by opening
              the Battle Manager and loading a different fight. */}
          <ErrorBoundary variant="panel" label="The battle tracker" placement="inline">
            <BattleTracker />
          </ErrorBoundary>

          <div id="footer">
            ©{new Date().getFullYear()}{" "}
            <a href="https://www.simulacrumtechnologies.com" target="_blank" rel="noreferrer">
              Simulacrum Technologies
            </a>
            . All rights reserved.{" "}
            {/* Wrapped so portrait can put it on a line of its own. Inline it
                stays exactly as it reads now; see .footerFinePrint. */}
            <span className="footerFinePrint">
              Website design and content are protected by copyright law. Built by DMs, for DMs.
            </span>
            <p>
              Join our{" "}
              <a href={DISCORD_URL} target="_blank" rel="noreferrer">
                Discord server
              </a>{" "}
              for updates and to provide feedback.
              {/* Sharing the Discord line rather than taking a third one: the
                  footer is permanently on screen under a frozen top, and a
                  line of page there is a line the roster does not get. */}
              <span className="footerSep" aria-hidden="true"> · </span>
              <button
                type="button"
                className="footerLink"
                onClick={() => setPrivacyOpen(true)}
              >
                Privacy Policy
              </button>
            </p>
          </div>

          {privacyOpen && <PrivacyPolicy onClose={() => setPrivacyOpen(false)} />}

          {!gateAvailable && (
            /* Deliberately quiet and non-blocking. Nothing is wrong with the
               tracker itself, and a patron who reads this knows the missing
               perks are our fault rather than a lapsed pledge. */
            <p className="gateUnavailable" role="status">
              We can&apos;t check Patreon supporter status right now, so supporter
              features are off. Nothing is wrong with your pledge — try again shortly,
              or tell us on{" "}
              <a href={DISCORD_URL} target="_blank" rel="noreferrer">
                Discord
              </a>
              .
            </p>
          )}

          <ConsentBanner />

          <DialogHost />
          {/* Boundaries cannot see a throw inside an onClick or a rejected
              promise. This does. */}
          <GlobalErrorNotice />
        </CombatProvider>
      </RosterProvider>
    </>
  );
}

export default App;
