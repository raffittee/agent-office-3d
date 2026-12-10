// The panels over the 3D office (P2-09/P2-10): top bar, sidebar, details drawer, feed, toasts, tooltip, settings,
// help and keyboard shortcuts. Keeps the camera's free area in line with what the panels cover.
import type { OfficeStore } from '../net/store';
import type { WorldApi, WorldSettings } from '../render3d/world';
import { canWalk } from '../core/boss/commands';
import { Alerts } from './alerts';
import { openHistory } from './conversation';
import { t } from '../../../shared/i18n';
import { openHelp, openSettings, SETTINGS_KEY } from './dialogs';
import { el, prefs } from './dom';
import { createDrawer } from './drawer';
import { isTypingTarget, nextWaiting, routeKey, type KeyAction } from './input-router';
import { sidebarTree } from './model';
import { createHud } from './hud';
import { setOwnerActionSink } from './owner-actions';
import { createFeed, createHoverTip, createToasts, createTopbar, quietToast } from './panels';
import { trackPresence } from './presence-dom';
import { withHudInset } from './card-anchor';
import { createAnchoredCard, createRequests, pendingRequests } from './requests';
import { createShell } from './shell';
import { createSidebar } from './sidebar';
import './ui.css';

/** Saved world settings (names, bubbles, liveliness, follow, cutaway). */
export function savedSettings(defaults: WorldSettings): WorldSettings {
  return prefs.get(SETTINGS_KEY, defaults);
}

export function createUI(root: HTMLElement, store: OfficeStore, world: WorldApi): void {
  const alerts = new Alerts(store, world);
  let closeDialog: (() => void) | null = null;
  const dialog = (open: () => () => void) => {
    closeDialog?.();
    const close = open();
    closeDialog = () => {
      close();
      closeDialog = null;
    };
  };
  // inside the desktop app: the widget bar, or window-mode buttons (a no-op in a browser)
  const shell = createShell(root, store, world, (open) => dialog(open));
  const topbar = createTopbar(
    store,
    world,
    {
      settings: () => dialog(() => openSettings(root, world, alerts)),
      help: () => dialog(() => openHelp(root)),
      history: () => dialog(() => openHistory(root)),
    },
    shell.topbarButtons,
  );
  // the camera's free area follows the list opening and closing (insets is defined below)
  const sidebar = createSidebar(store, world, () => insets());
  const drawer = createDrawer(store, world, (open) => dialog(open));
  const requests = createRequests(store, world);
  const feed = createFeed(store, world);
  const toasts = createToasts(store, world);
  root.append(topbar, sidebar.el, feed, drawer.el, requests.el, toasts, createHoverTip(store, world));
  const sim = world.sim;
  // owner actions the server accepted send the Boss to that agent (P10-16); a refusal never does
  setOwnerActionSink((a) => sim.bossActions.push(a));
  // is the owner here? Deliberate input keeps walk mode from handing the Boss back (P10-17)
  const presence = trackPresence(() => {
    if (sim.boss?.control === 'player') sim.arbiter.onPlayerInput(sim.now);
  });
  world.setPresence(() => presence.present());

  /** What the panels cover (CSS px), last told to the camera; the anchored card keeps out of it too. */
  let viewInsets = { top: 64, left: 0, right: 0, bottom: 0 };
  let ambient = false;
  const insets = () => {
    if (shell.insets) viewInsets = shell.insets();
    else {
      const narrow = innerWidth < 760;
      // below the top bar, whatever its height is (it is taller on a touch screen)
      const top = Math.round(topbar.getBoundingClientRect().bottom) + 8;
      viewInsets = { top, left: narrow ? 0 : sidebar.width(), right: narrow ? 0 : drawer.width(), bottom: 0 };
    }
    // ambient mode hides the top bar and the sidebar: the office gets the whole window (the drawer stays)
    if (ambient) viewInsets = { ...viewInsets, top: 0, left: 0 };
    world.setViewInsets(viewInsets);
  };
  // P10-24: a click on a waiting agent opens its request card next to it (the same card as the panel's)
  let hudEl: HTMLElement | null = null;
  const anchored = createAnchoredCard(root, store, world, requests, () => {
    // keep clear of the HUD too: it is the way out of ambient mode
    const r = hudEl?.getBoundingClientRect();
    return withHudInset(viewInsets, r ? { top: r.top, bottom: r.bottom, width: r.width, height: r.height } : null, innerHeight);
  });
  world.onRequestPick((agentId, requestId) => anchored.pick(agentId, requestId));
  world.onSelect(() => requestAnimationFrame(insets));
  addEventListener('resize', insets);
  insets();

  // a screen-reader line for shortcuts that change nothing visible (J with nobody waiting)
  const status = el('div', 'ui-sr');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  root.append(status);
  const announce = (text: string) => {
    status.textContent = '';
    requestAnimationFrame(() => (status.textContent = text));
  };

  // ---- walk mode and ambient mode (P10-17, P10-11)
  const walking = () => sim.boss?.control === 'player';
  const hud = createHud(
    store,
    {
      walk: () => run({ do: 'toggle-walk' }),
      next: () => run({ do: 'next-waiting' }),
      ambient: () => run({ do: 'toggle-ambient' }),
    },
    feed,
  );
  root.append(hud.el);
  hudEl = hud.el;
  const refreshHud = () => {
    const snap = store.snapshot;
    hud.update({ walking: walking(), ambient, boss: canWalk(sim), waitingCount: snap ? snap.agents.filter((a) => a.status === 'waiting').length : 0 });
  };
  store.on('snapshot', refreshHud);
  // the Boss can be turned off in the settings, or walk mode can end by itself: look again now and then
  setInterval(refreshHud, 250);
  const setWalk = (on: boolean) => {
    if (on === walking()) return;
    if (on && !canWalk(sim)) {
      // nothing to walk: no visible change, no stuck state, only a line for screen readers
      announce(sim.boss ? t('Nothing to walk yet: the office has no boss desk.') : t('The Boss is off. Turn it on in Settings to walk it.'));
      return;
    }
    sim.dispatch({ kind: 'walk-mode', on });
    announce(on ? t('Walk mode on. Click the floor to send the Boss there. Press G or Escape to stop.') : t('Walk mode off. The Boss is on its own again.'));
    refreshHud();
  };
  const setAmbient = (on: boolean) => {
    if (on === ambient) return;
    ambient = on;
    root.classList.toggle('ui-ambient', on);
    announce(on ? t('Ambient mode on. Press H or Escape to show the panels.') : t('Panels shown.'));
    requestAnimationFrame(insets);
    refreshHud();
  };
  // walk mode times out after 60 s without input: the director has the Boss again
  world.onBossEvent(() => {
    quietToast(toasts, t('The Boss is back on its own'));
    refreshHud();
  });
  refreshHud();

  // every open modal (the ones opened through dialog() and any other, e.g. the shell's); the last one is on top
  const modals = () => [...document.querySelectorAll<HTMLElement>('.ui-modal-back')];
  /** Closes only the top dialog, through its own Close button so its clean-up runs (timers, nested dialogs). */
  const closeTopDialog = () => {
    const top = modals().pop();
    if (!top) return;
    const btn = top.querySelector<HTMLButtonElement>('.ui-modal > button');
    if (btn) btn.click();
    else top.remove();
    if (!modals().length) closeDialog = null;
  };

  const save = () => prefs.set(SETTINGS_KEY, world.getOptions());
  const run = (action: KeyAction): void => {
    switch (action.do) {
      case 'close-dialog':
        return closeTopDialog();
      case 'close-card':
        return anchored.close();
      case 'exit-walk':
        return setWalk(false);
      case 'exit-ambient':
        return setAmbient(false);
      case 'deselect':
        return world.select(null);
      case 'camera-escape':
        world.cameraKey('Escape');
        return;
      case 'focus-search':
        return sidebar.focusSearch();
      case 'help':
        return dialog(() => openHelp(root));
      case 'settings':
        return dialog(() => openSettings(root, world, alerts));
      case 'toggle-names':
        world.setOptions({ showNames: !world.getOptions().showNames });
        return save();
      case 'cycle-bubbles': {
        const order = ['all', 'important', 'none'] as const;
        const cur = order.indexOf(world.getOptions().bubbles);
        world.setOptions({ bubbles: order[(cur + 1) % order.length]! });
        return save();
      }
      case 'next-waiting': {
        const snap = store.snapshot;
        // the sidebar's order, ignoring its search and provider filters: J never skips someone who needs you
        const order = snap ? sidebarTree(snap, { query: '', providers: new Set() }).flatMap((r) => r.agents.map((x) => x.agent)) : [];
        const sel = world.getSelection();
        const id = nextWaiting(order, sel?.type === 'agent' ? sel.id : null);
        if (id) {
          // its request card first (with the interactive features on), then the selection, as a click on it does
          const req = pendingRequests(snap).find((p) => p.agent.id === id && p.agent.status === 'waiting');
          if (req) anchored.pick(id, req.request.id);
          world.select({ type: 'agent', id }, { focus: true });
        } else announce(t('No agent needs you right now.'));
        return;
      }
      case 'toggle-sidebar':
        sidebar.toggle();
        requestAnimationFrame(insets);
        return;
      case 'toggle-walk':
        return setWalk(!walking());
      case 'toggle-ambient':
        return setAmbient(!ambient);
      case 'camera':
        world.cameraKey(action.key);
        return;
      case 'none':
        return;
    }
  };

  // P10-26: the one keyboard listener. Keys typed into fields, or already handled by a panel (the sidebar's arrow
  // keys, a dialog's Tab trap), never reach the office.
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const action = routeKey(e.key, {
      typing: isTypingTarget(e.target instanceof Element ? e.target : null),
      modifier: e.ctrlKey || e.metaKey || e.altKey,
      dialogOpen: modals().length > 0,
      cardOpen: anchored.isOpen(),
      walkMode: walking(),
      ambient,
      selection: world.getSelection() !== null,
    });
    if (action.do === 'none') return;
    e.stopPropagation();
    e.preventDefault();
    run(action);
  });
}
