const fs = require('fs')
const botManager = require('./bot.js')
const { runPreview } = require('./preview')

// Workflows: actions with "steps" in the config. Each step runs an action of this Jaime (no "bot")
// or of a bot (by its name), waits until it ends and goes on only if it succeeded.
//   { name: 'Deploy to uat', key: 'deploy-uat', steps: [
//       { bot: 'AG-W25', action: 'send-site-dlls', param: 'uat:{param}' },
//       { bot: 'AG-U25', action: 'update-dlls' } ] }
// "{param}" in a step param is replaced by the param chosen on the board for the workflow.

const POLL_EVERY = 10 * 1000
const DEFAULT_STEP_TIMEOUT = 120   // minutes, "timeout" in the step changes it

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const UTC_LINE = /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/

const stepParam = (step, param) => step.param === undefined ? undefined : step.param.split('{param}').join(param || '')

// Log names: "<date>" while running, "<date>-<code>" when done
const parseLogName = (name) => {
  const separator = name.indexOf('-')
  return separator > -1
    ? { date: Number(name.substring(0, separator)), status: Number(name.substring(separator + 1)) }
    : { date: Number(name), status: -1 }
}

// Where each step runs: this Jaime or a bot (index by its name)
const resolveSteps = async (steps, serverName, localActions) => {
  const botActions = steps.some(step => step.bot) ? await botManager.getActions() : []
  return steps.map(step => {
    if (!step.bot || step.bot === serverName) {
      const action = localActions.find(action => action.key === step.action)
      if (!action) {
        throw new Error(`Step "${step.action}": no such action in this Jaime`)
      }
      return { ...step, server: serverName || 'this Jaime', name: action.name, bot: undefined, local: action }
    }
    const action = botActions.find(action => action.group === step.bot && action.key === step.action)
    if (!action) {
      throw new Error(`Step "${step.action}": no such action in bot "${step.bot}" (or the bot is not answering)`)
    }
    return { ...step, server: step.bot, name: action.name, botIndex: action.bot }
  })
}

const stepsText = (steps, param) => steps.map((step, index) => {
  const p = stepParam(step, param)
  return `  ${index + 1}. ${step.name}${p ? ` [${p}]` : ''} on ${step.server}`
}).join('\n')

module.exports = ({ serverName, localActions, execute, getLogList, log }) => {
  const logNames = async (step) => {
    if (step.local) {
      return getLogList(step.action)
    }
    const resp = await botManager.getLogList(step.botIndex, step.action, 'action')
    return JSON.parse(resp)
  }

  const logContent = async (step, name) => {
    if (step.local) {
      return fs.readFileSync(`${__dirname}/actions/${step.action}/logs/${name}.log`, 'utf8')
    }
    return await botManager.getLog(step.botIndex, step.action, String(parseLogName(name).date), 'action')
  }

  const lastDate = (names) => names.map(name => parseLogName(name).date).reduce((max, date) => Math.max(max, date), 0)

  // Runs a step and waits for its log to end: returns its final status (code)
  const runStep = async (step, param, workflowLog) => {
    let since = lastDate(await logNames(step))
    if (step.local) {
      execute(step.action, param)
    } else {
      const status = await botManager.executeAction(step.botIndex, step.action, param)
      if (status !== 200) {
        log(workflowLog, `Could not start it on ${step.server}`)
        return 1
      }
    }
    const timeout = Date.now() + (step.timeout || DEFAULT_STEP_TIMEOUT) * 60 * 1000
    while (Date.now() < timeout) {
      await sleep(POLL_EVERY)
      let names
      try {
        names = await logNames(step)
      } catch (err) {
        continue   // the bot may be busy or restarting: keep waiting
      }
      const ended = names.map(parseLogName).filter(entry => entry.date > since && entry.status !== -1).sort((a, b) => a.date - b.date)
      if (ended.length > 0) {
        const entry = ended[0]
        const name = names.find(n => parseLogName(n).date === entry.date)
        try {
          const content = await logContent(step, name)
          const lines = String(content).split(/\r?\n/).filter(line => line.trim() && !UTC_LINE.test(line.trim()))
          log(workflowLog, lines.map(line => `  | ${line}`).join('\n'))
        } catch (err) {
          log(workflowLog, `  (could not read the step log: ${err.message})`)
        }
        if (entry.status === 10) {   // the action asked to run again: wait for that run
          since = entry.date
          continue
        }
        return entry.status
      }
    }
    log(workflowLog, `Timed out after ${step.timeout || DEFAULT_STEP_TIMEOUT} minutes waiting for the step to end`)
    return 1
  }

  return {
    // Same contract as a script: logs into logFile and resolves the exit code
    run: async (action, logFile, param) => {
      let steps
      try {
        steps = await resolveSteps(action.steps, serverName, localActions)
      } catch (err) {
        log(logFile, `== Error == \r\n${err.message}`)
        return 1
      }
      log(logFile, `Steps:\n${stepsText(steps, param)}`)
      let warnings = false
      for (let index = 0; index < steps.length; index++) {
        const step = steps[index]
        const p = stepParam(step, param)
        log(logFile, `== Step ${index + 1}/${steps.length}: ${step.name}${p ? ` [${p}]` : ''} on ${step.server}`)
        const code = await runStep(step, p, logFile)
        if (code === 3) {
          warnings = true
        } else if (code !== 0) {
          log(logFile, `== Error == \r\nStep ${index + 1} failed (code ${code})${index < steps.length - 1 ? ': the next steps were not run' : ''}`)
          return 1
        }
      }
      return warnings ? 3 : 0
    },

    // Steps + the preview of the first one (the next ones depend on what the previous did)
    preview: async (action, param) => {
      let steps
      try {
        steps = await resolveSteps(action.steps, serverName, localActions)
      } catch (err) {
        return { code: 1, output: err.message }
      }
      let output = `Steps:\n${stepsText(steps, param)}\n`
      const first = steps[0]
      const p = stepParam(first, param)
      const preview = first.local
        ? await runPreview(first.local, p)
        : await botManager.previewAction(first.botIndex, first.action, p)
      if (preview.output) {
        output += `\nStep 1 preview, ${first.name} on ${first.server}:\n${preview.output}`
      }
      return { code: preview.code, output }
    }
  }
}
