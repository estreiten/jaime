const config = require('./config')
const botManager = require('./bot.js')
const actionManager = require('./action.js')
const getState = require('./state')

// Signature of everything the board shows that changes when something runs:
// if it differs from the one the page was drawn with, the page reloads (see public/script.js)
module.exports = async () => {
  const local = getState(__dirname, Object.keys(config.env || {}), (config.actions || []).filter(action => !action.steps).concat((config.actions || []).filter(action => action.steps)), actionManager.isPaused)
  const bots = await botManager.getStates()
  const all = { ...local, ...bots }
  return Object.keys(all).sort().map(key => `${key}=${all[key]}`).join('|')
}
