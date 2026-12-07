const fs = require('fs')

// Cheap snapshot of what changes when something runs: the latest log of each env and action
// (its name ends with "-<code>" once it ended) and whether scheduled actions are paused.
// The Jaime Manager board polls it to refresh itself when something starts or ends.
const lastLog = (logsPath) => {
  try {
    return fs.readdirSync(logsPath)
      .filter(file => file.endsWith('.log'))
      .map(file => file.substring(0, file.length - 4))
      .reduce((last, name) => (!last || parseInt(name) > parseInt(last)) ? name : last, '')
  } catch (err) {
    return ''
  }
}

module.exports = (baseDir, envNames, actions, isPaused) => {
  const state = {}
  for (const envName of envNames) {
    state[`env:${envName}`] = lastLog(`${baseDir}/env/${envName}/logs`)
  }
  for (const action of actions) {
    state[`action:${action.key}`] = lastLog(`${baseDir}/actions/${action.key}/logs`) + (action.cron && isPaused(action.key) ? ':paused' : '')
  }
  return state
}
