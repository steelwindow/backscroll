// Chrome slows down timers in tabs you aren't looking at, but not in workers.
// Keeping time here lets a scan run at full speed while you use another tab.
onmessage = ({ data: { id, ms } }) => setTimeout(() => postMessage(id), ms);
