// Controls a Chrome tab the way a person would: look at the screen, move the
// mouse, click. Uses chrome.debugger, so Chrome shows its own "started
// debugging this browser" bar the whole time, and Cancel there stops us.

export class Stopped extends Error {}

const timer = new Worker(new URL('./timer.js', import.meta.url));
const sleeping = new Map();
let nextSleep = 0;
timer.onmessage = ({ data: id }) => {
  sleeping.get(id)();
  sleeping.delete(id);
};
export const sleep = (ms) => new Promise((resolve) => {
  sleeping.set(++nextSleep, resolve);
  timer.postMessage({ id: nextSleep, ms });
});

/** The background tabs one job works in, next to the app's own tab. */
// Remembered until Chrome closes, so tabs left by an app page that was closed
// or reloaded mid-scan can be tidied up.
const remember = (tabs) => chrome.storage.session.set({ working: tabs.map((t) => t.id) });
export async function closeLeftovers() {
  const { working = [] } = await chrome.storage.session.get('working');
  await Promise.all(working.map((id) => chrome.tabs.remove(id).catch(() => {})));
  await remember([]);
}

export class Workspace {
  constructor(home, signal, onCancel) {
    this.home = home;
    this.signal = signal;
    this.tabs = [];
    this.closedByUser = false;
    const ours = (id) => this.tabs.some((t) => t.id === id);
    this.onDetach = (source, reason) => {
      if (reason === 'canceled_by_user' && ours(source.tabId)) onCancel();
    };
    this.onRemoved = (id) => {
      if (!ours(id)) return;
      this.closedByUser = true;
      onCancel();
    };
    // Chrome sends the next screencast frame only once the last is acknowledged.
    this.onEvent = ({ tabId }, method, params) => {
      if (method === 'Page.screencastFrame' && ours(tabId)) {
        chrome.debugger.sendCommand({ tabId }, 'Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
      }
    };
    chrome.debugger.onEvent.addListener(this.onEvent);
    chrome.debugger.onDetach.addListener(this.onDetach);
    chrome.tabs.onRemoved.addListener(this.onRemoved);
  }

  async openTab() {
    const app = await chrome.tabs.getCurrent();
    // robots.txt is a tiny page on the right site.
    const { id } = await chrome.tabs.create({ url: `${this.home}/robots.txt`, active: false, windowId: app.windowId, index: app.index + 1 });
    const tab = new ControlledTab(id, this.signal);
    this.tabs.push(tab);
    await remember(this.tabs);
    await tab.attach();
    // Until it arrives the tab is blank, and requests to the site would fail.
    if (!(await tab.waitFor(() => location.protocol === 'https:'))) throw new Error(`${this.home} didn’t open. Check your connection.`);
    return tab;
  }

  stopListening() {
    remember([]);
    chrome.debugger.onEvent.removeListener(this.onEvent);
    chrome.debugger.onDetach.removeListener(this.onDetach);
    chrome.tabs.onRemoved.removeListener(this.onRemoved);
  }

  /** Hands one tab to the user, no longer controlled, and closes the rest. */
  async release(tab = this.tabs[0]) {
    this.stopListening();
    await chrome.debugger.detach({ tabId: tab.id }).catch(() => {});
    await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
    await chrome.tabs.remove(this.tabs.filter((t) => t !== tab).map((t) => t.id)).catch(() => {});
  }

  async close() {
    this.stopListening();
    await chrome.tabs.remove(this.tabs.map((t) => t.id)).catch(() => {});
  }
}

class ControlledTab {
  constructor(id, signal) {
    this.id = id;
    this.signal = signal;
  }

  async attach() {
    await chrome.debugger.attach({ tabId: this.id }, '1.3');
    await this.send('Page.enable');
    // Lets background tabs load and play video as if they were the front one.
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }

  async send(method, params = {}) {
    if (this.signal.aborted) throw new Stopped();
    try {
      return await chrome.debugger.sendCommand({ tabId: this.id }, method, params);
    } catch (err) {
      if (this.signal.aborted) throw new Stopped();
      throw err;
    }
  }

  async run(fn, ...args) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    }
    return result.value;
  }

  async goto(url) {
    const { errorText } = await this.send('Page.navigate', { url });
    if (errorText) throw new Error(`Couldn't load the page (${errorText})`);
  }

  /** Re-runs fn in the page until it returns something truthy. Null on timeout. */
  async waitFor(fn, args = [], timeout = 15000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      // The page can be swapped out mid-navigation; that is a "not yet".
      const value = await this.run(fn, ...args).catch((err) => {
        if (err instanceof Stopped) throw err;
        return null;
      });
      if (value) return value;
      await sleep(150);
    }
    return null;
  }

  async click({ x, y }) {
    const at = { x, y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await sleep(80);
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
  }

  async screenshot(rect) {
    // Chrome barely draws background tabs, and a screenshot of one can hang for
    // ten seconds. A tiny screencast, whose frames we ignore, keeps it drawing.
    // It carries on from page to page, and starting it twice is an error.
    if (!this.drawing) {
      await this.send('Page.startScreencast', { format: 'jpeg', quality: 10, maxWidth: 64, maxHeight: 64 });
      this.drawing = true;
    }
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 85,
      clip: { ...rect, scale: Math.min(2, 900 / rect.width) },
    });
    return `data:image/jpeg;base64,${data}`;
  }
}
