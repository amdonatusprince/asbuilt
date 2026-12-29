// Browsers slow timers down in hidden tabs, but not in a worker. The recorder is hidden while you work.
setInterval(() => postMessage(0), 1000);
