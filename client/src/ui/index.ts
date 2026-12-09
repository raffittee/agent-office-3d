// The panels over the 3D office (P2-09/P2-10): top bar, sidebar, details drawer, feed, toasts, tooltip, settings,
// help and keyboard shortcuts. Keeps the camera's free area in line with what the panels cover.
import type { OfficeStore } from '../net/store';
import type { WorldApi, WorldSettings } from '../render3d/world';
import { Alerts } from './alerts';
import { openHistory } from './conversation';
import { t } from '../../../shared/i18n';
import { openHelp, openSettings, SETTINGS_KEY } from './dialogs';
import { el, prefs } from './dom';
import { createDrawer } from './drawer';
import { isTypingTarget, nextWaiting, routeKey, type KeyAction } from './input-router';
import { sidebarTree } from './model';
import { createFeed, createHoverTip, createToasts, createTopbar } from './panels';
import { createAnchoredCard, createRequests } from './requests';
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
  const sidebar = createSidebar(store, world);
  const drawer = createDrawer(store, world, (open) => dialog(open));
  const requests = createRequests(store, world);
  root.append(topbar, sidebar.el, createFeed(store, world), drawer.el, requests.el, createToasts(store, world), createHoverTip(store, world));

  /** What the panels cover (CSS px), last told to the camera; the anchored card keeps out of it too. */
  let viewInsets = { top: 64, left: 0, right: 0, bottom: 0 };
  const insets = () => {
    if (shell.insets) viewInsets = shell.insets();
    else {
      const narrow = innerWidth < 760;
      viewInsets = { top: 64, left: narrow ? 0 : sidebar.width(), right: narrow ? 0 : drawer.width(), bottom: 0 };
    }
    world.setViewInsets(viewInsets);
  };
  // P10-24: a click on a waiting agent opens its request card next to it (the same card as the panel's)
  const anchored = createAnchoredCard(root, store, world, requests, () => viewInsets);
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
      case 'exit-walk': // walk mode (P10-17) isn't built yet
        return;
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
        if (id) world.select({ type: 'agent', id }, { focus: true });
        else announce(t('No agent needs you right now.'));
        return;
      }
      case 'toggle-sidebar':
        sidebar.toggle();
        requestAnimationFrame(insets);
        return;
      case 'toggle-walk': // walk mode lands in P10-17
        return;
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
      walkMode: false, // P10-17
      selection: world.getSelection() !== null,
    });
    if (action.do === 'none') return;
    e.stopPropagation();
    e.preventDefault();
    run(action);
  });
}
