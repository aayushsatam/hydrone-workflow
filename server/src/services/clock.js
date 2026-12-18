// One source of "now", so tests and the demo can move through time.
let offsetMs = 0;

module.exports = {
  now: () => new Date(Date.now() + offsetMs),
  set(date) {
    offsetMs = new Date(date).getTime() - Date.now();
  },
  advanceDays(days) {
    offsetMs += days * 24 * 3600 * 1000;
  },
  reset() {
    offsetMs = 0;
  },
};
