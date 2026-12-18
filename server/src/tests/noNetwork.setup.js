// Safety net: tests may only talk to this computer's in-memory database and app.
// A test that needs an outside service must replace fetch with a mock.
global.fetch = async (url) => {
  throw new Error(`Tests must not call external services: ${new URL(url).host}`);
};
