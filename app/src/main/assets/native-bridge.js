(function () {
  'use strict';

  const native = window.VNAndroid;
  if (!native || window.__vnAndroidReady) return;
  window.__vnAndroidReady = true;

  let nextCallId = 0;
  const calls = Object.create(null);
  const listeners = Object.create(null);

  function invoke(method, args) {
    return new Promise((resolve, reject) => {
      const id = String(++nextCallId);
      calls[id] = { resolve, reject };
      native.invoke(method, JSON.stringify(args || {}), id);
    });
  }

  window.__vnAndroidComplete = function (id, success, result) {
    const pending = calls[id];
    if (!pending) return;
    delete calls[id];
    let value;
    try { value = JSON.parse(result || '{}'); } catch (_) { value = {}; }
    if (success) pending.resolve(value);
    else pending.reject(new Error(value.message || 'Android operation failed.'));
  };

  function callTogether(buttonId, attempt) {
    const together = window.VNTogether;
    if (!together || !together.active || !together.active()) {
      if (attempt < 12) setTimeout(() => callTogether(buttonId, attempt + 1), 400);
      return;
    }
    try {
      if (buttonId === 11 && together.prev) together.prev();
      else if (buttonId === 12 && together.toggle) together.toggle();
      else if (buttonId === 13 && together.next) together.next();
    } catch (error) {
      console.error('[android] Together media action failed', error);
    }
  }

  window.__vnDispatchNativeMediaAction = function (action) {
    if (!action) return;
    if (action.scope === 'together') {
      callTogether(action.buttonId, 0);
      return;
    }
    const handlers = listeners.buttonClicked || [];
    if (handlers.length) {
      handlers.slice().forEach(handler => handler({ buttonId: action.buttonId }));
      return;
    }
    const music = window.VNMusic;
    if (!music) return;
    try {
      if (action.buttonId === 11 && music.prev) music.prev();
      else if (action.buttonId === 12 && music.toggle) music.toggle();
      else if (action.buttonId === 13 && music.next) music.next();
    } catch (error) {
      console.error('[android] Music media action failed', error);
    }
  };

  function addListener(eventName, handler) {
    if (!listeners[eventName]) listeners[eventName] = [];
    listeners[eventName].push(handler);
    return Promise.resolve({
      remove: function () {
        listeners[eventName] = (listeners[eventName] || []).filter(item => item !== handler);
      }
    });
  }

  const plugins = {
    VNFcm: {
      requestNotifications: () => invoke('requestNotifications'),
      getToken: () => invoke('getToken'),
      getLaunch: () => invoke('getLaunch'),
      status: () => invoke('status'),
      openFullScreenSettings: () => invoke('openFullScreenSettings'),
      requestBattery: () => invoke('requestBattery'),
      openNotificationSettings: () => invoke('openNotificationSettings'),
      openBatterySettings: () => invoke('openBatterySettings')
    },
    ForegroundService: {
      startForegroundService: options => invoke('startForegroundService', options),
      updateForegroundService: options => invoke('updateForegroundService', options),
      stopForegroundService: () => invoke('stopForegroundService'),
      addListener
    }
  };

  Object.defineProperty(window, 'Capacitor', {
    configurable: false,
    value: {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
      Plugins: plugins
    }
  });

  window.addEventListener('vn-native-media-action', event => {
    window.__vnDispatchNativeMediaAction(event.detail);
  });

  let togetherSignature = 'inactive';
  function syncTogetherNotification() {
    try {
      const together = window.VNTogether;
      const state = together && together.active && together.active()
        && together._state && together._state();
      if (!state) {
        if (togetherSignature !== 'inactive') {
          togetherSignature = 'inactive';
          native.setTogether(false, '', '', false, '');
        }
        return;
      }

      const kind = state.kind || 'listen';
      const source = state.src || {};
      const title = source.label || source.title || 'Together';
      const body = 'Together · ' + (state.title || 'Session')
        + (state.playing ? ' · Playing' : ' · Active');
      const signature = [kind, title, body, !!state.playing].join('|');
      if (signature === togetherSignature) return;
      togetherSignature = signature;
      native.setTogether(true, title, body, !!state.playing, kind);
    } catch (_) {}
  }

  setInterval(syncTogetherNotification, 1000);
  document.addEventListener('visibilitychange', syncTogetherNotification);

  try {
    const queued = native.consumeMediaAction();
    if (queued) {
      setTimeout(() => window.__vnDispatchNativeMediaAction(JSON.parse(queued)), 600);
    }
  } catch (_) {}
})();
