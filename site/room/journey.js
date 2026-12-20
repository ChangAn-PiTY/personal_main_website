import { stations, indexFor, readRoute } from './stations.js';

// URL keys distinguish the camera stop (#desk) from its open section (#projects).
// Transient previews, drag angles, and selected items never add extra history steps.
export function createJourney(onTravel) {
  let key = 'room',
    index = 0,
    travelling = false,
    entry = null,
    departure = null;
  const selected = () => key === stations[index].detail;
  const saved = () => history.state || {};
  let localEntry = 0;
  // In an HTTP device preview, these identifiers only distinguish history entries.
  const entryId = () =>
    globalThis.crypto?.randomUUID?.() ?? 'visit-' + performance.timeOrigin + '-' + ++localEntry;
  function remember(data) {
    if (location.hash !== '#' + key) return;
    history.replaceState({ ...saved(), ...data }, '', location.href);
  }
  function visit(next, { restore = false, instant = false, replace = false, context = {} } = {}) {
    const at = indexFor(next);
    if (at < 0) return;
    const previous = key;
    if (!restore && next === key) {
      if (travelling || selected()) return;
      remember({ angles: [0, 0] });
    }
    if (restore) {
      departure = null;
      entry = saved().entry || entryId();
      history.replaceState({ ...saved(), entry }, '', '#' + next);
    } else if (next !== key) {
      // A reversal cancels the provisional stop instead of recording the same
      // room twice. Never pop an entry originating outside this instance.
      if (travelling && departure === next) {
        history.back();
        return;
      }
      const retarget = travelling && departure !== null;
      if (!retarget) departure = replace ? null : key;
      entry = entryId();
      const fromStop = departure === stations[at].id && next === stations[at].detail;
      history[retarget || replace ? 'replaceState' : 'pushState'](
        { ...context, entry, fromStop },
        '',
        '#' + next,
      );
    }
    key = next;
    index = at;
    travelling = true;
    onTravel({ previous, key, index, instant, restore, state: restore ? saved() : {} });
  }
  function restore() {
    const next = readRoute();
    if (next !== key || saved().entry !== entry) visit(next, { restore: true });
  }
  addEventListener('popstate', restore);
  addEventListener('hashchange', restore);
  return {
    get index() {
      return index;
    },
    get key() {
      return key;
    },
    get moving() {
      return travelling;
    },
    get inside() {
      return selected();
    },
    get station() {
      return stations[index];
    },
    get state() {
      return saved();
    },
    visit,
    remember,
    start() {
      visit(readRoute(), { restore: true, instant: true });
    },
    arrived() {
      travelling = false;
      departure = null;
    },
    step(dir) {
      const target = stations[index + dir];
      if (target) visit(target.id);
    },
    open() {
      if (index) visit(stations[index].detail);
    },
    close() {
      // Return to the same camera angle when the visitor opened this panel from its stop.
      if (selected() && saved().fromStop) history.back();
      else visit(stations[index].id, { replace: true });
    },
    home() {
      visit('room');
    },
  };
}
