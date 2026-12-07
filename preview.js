const fs = require('fs')
const { spawnScript, killScript } = require('./runner')

const PREVIEW_TIMEOUT = 3 * 60 * 1000

// "confirm: true" actions: runs actions/<key>/preview.sh (same parameter as run.sh, it should only
// show what run.sh would do) and returns its output so the board can ask for confirmation.
// Without a preview.sh the board just asks "Run ...?".
const runPreview = (action, param) => new Promise((resolve) => {
  const scriptFile = `${__dirname}/actions/${action.key}/preview.sh`
  if (!fs.existsSync(scriptFile)) {
    return resolve({ code: 0, output: '' })
  }
  let output = ''
  let finished = false
  const child = spawnScript(scriptFile, param ? [param] : [], action.root)
  const timer = setTimeout(() => {
    output += '\n(the preview took too long and was stopped)'
    killScript(child)
  }, PREVIEW_TIMEOUT)
  const done = (code) => {
    if (!finished) {
      finished = true
      clearTimeout(timer)
      resolve({ code: code === null ? 1 : code, output })
    }
  }
  child.stdout.on('data', data => { output += data })
  child.stderr.on('data', data => { output += data })
  child.on('error', err => {
    output += `\n${err.message}`
    done(1)
  })
  child.on('close', done)
})

module.exports = { runPreview }
