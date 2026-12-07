const envManager = require('./env.js');
const actionManager = require('./action.js');
const config = require('./config');
const { ownIp } = require('./host');
const boardState = require('./boardState');

const escapeAttr = (txt) => String(txt).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

// "links" in an env config: [{ name: 'AGSites', url: 'http://{host}' }]; {host} = the IP of the server the env is on
const envLinksHtml = (env) => {
  if (!Array.isArray(env.links) || env.links.length === 0) {
    return ''
  }
  const host = env.bot !== undefined ? env.host : ownIp()
  return '<div class="flex justify-center flex-wrap my-2">' + env.links.map(link =>
    `<a class="btn condensed secondary env-link mx-1" href="${escapeAttr(String(link.url).split('{host}').join(host || ''))}" target="_blank" rel="noopener">🌐<span class="ml-2">${link.name || 'Open'}</span></a>`
  ).join('') + '</div>'
}

// Display only: "1.2" is shown as "1.2.0"; the real version is still what gets selected and sent
const displayVersion = (version) => /^\d+\.\d+$/.test(version) ? `${version}.0` : version

// Action params: a select, or with "multiple: true" a checkbox list.
// Nothing checked = all, unless "required: true" (then RUN stays disabled until something is checked).
// A "---" line in params.txt is a separator.
const paramsHtml = (action) => {
  if (!action.params || action.params.length === 0) {
    return ''
  }
  if (action.multiple) {
    const items = action.params.reduce((html, param) => html += param === '---' ? '<hr>' :
      `<label><input type="checkbox" value="${param}" onchange="updateParamsSummary(this)"> ${param}</label>`, '')
    return `<details class="params params-multiple my-1"${action.required ? ' data-required' : ''}>
              <summary class="params-btn">${action.required ? 'Select' : 'All'}</summary>
              <div class="params-list">${items}</div>
            </details> `
  }
  const options = action.params.reduce((html, param) => html += param === '---' ? '<option disabled>──────</option>' :
    `<option value="${param}">${param}</option>`, '')
  return `<select class="params params-btn my-1">${options}</select> `
}

// RUN button: disabled while running, or while a required param is not chosen yet
const runBtnClass = (action, status) => {
  const needsParam = action.multiple && action.required && action.params && action.params.length > 0
  return (status == -1 || needsParam ? ' btn-disabled' : '')
}
const runBtnData = (action, status) => (status == -1 ? ' data-running' : '') + (action.multiple && action.required ? ' data-needs-param' : '') +
  (action.confirm ? ` data-confirm data-name="${action.name}" data-server="${action.steps ? '' : (action.group || '')}"` : '')

const getStatusTxt = (status) => {
  if (isNaN(status)) {
    return 'progress'
  }
  const statInt = parseInt(status)
  switch (statInt) {
    case 0: return 'success'
    case -2: return 'new'
    case -1: return 'progress'
    default: return 'error'
  }
}

const environmentsHtml = async () => {
  const environments = await envManager.getEnvironments()
  let html = '<div class="flex flex-wrap flex-mobile">'
  let isRunning = false
  for (let index = 0; index < environments.length; index++) {
      const env = environments[index];
      const hasLogs = !!env.logs && env.logs.length > 0
      const status =  hasLogs ? env.logs[0].status : -2
      const statusTxt = getStatusTxt(status)
      if (status === -1) {
        isRunning = true
      }
      html += `<div class="flex-column mr-4 mb-2 py-2 px-4 list-item align-center bg-${statusTxt}">
                <div class="title full-width text-center header">${env.name.toUpperCase()}</div>
                ${envLinksHtml(env)}`
      if (!!env.versioning && !!env.releases) {
        html += `<div id="${env.name.toLowerCase()}Version" class="select-container"
                    style="grid-template-areas:
                      '${env.versioning.properties.map(prop => prop + '-label').join(' ')}'
                      '${env.versioning.properties.join(' ')}'">`
        for (let index = 0; index < env.versioning.properties.length; index++) {
          const version = env.versioning.properties[index];
          const currentVersion = env.versions[version] || ''
          html += `<label for="${version}" style="grid-area:${version}-label">${version} version</label>
                   <input name="${version}" style="grid-area:${version}" value="${displayVersion(currentVersion)}" data-real="${currentVersion}" />
                   <select name="${version}" style="grid-area:${version}" onclick="openVersionSelect(this)" onchange="selectVersion(this)" onblur="blurVersionSelect()">
                     <option id="fakeOption" value="" class="hidden"></option>`
          for (let index2 = 0; index2 < env.releases.list.length; index2++) {
            const release = env.releases.list[index2]
            html += `<option${release === env.versions[version] ? ' selected' : ''} value="${release}">
            ${release === env.releases.current ? '- ' : ''}
              ${displayVersion(release)}
              ${release === env.releases.current ? ' -' : ''}
            </option>`
          }
          html += '</select>'
        }
        html += '</div>'
      }
      html += '<div class="flex-max text-center">';
      if (env.logs.length === 0) {
        html += 'Not updated yet'
      } else {
        for (let index = 0; index < env.logs.length && index < 3; index++) {
          const log = env.logs[index];
          const date = parseInt(log.date);
          const logStatus = log.status == 0 ? 'success' : log.status === 3 ? 'warn' : log.status > 0 ? 'error' : 'progress'
          html += `<div 
                    class="sublist-item btn flex item-${logStatus} ${index === 0 ? ' mb-8' : ''}"
                    onclick="showLog('env', '${env.name}', '${env.name}', ${date}, ${log.status}${env.bot  !== undefined ? ', ' + env.bot : ''})">
                    <div class="icon icon-${logStatus}">${log.status == 0 ? '✔' : log.status === 3 ? '⚠️' : log.status > 0 ? '✖' : '⌛'}</div>
                    <span class="date">${date}</span></div>`
        }
        if (env.logs.length > 3) {
          html += `<div class="btn secondary text-bold pa-0 ma-2" onclick="listLogs('env', '${env.name}', '${env.name}'${env.bot  !== undefined && env.bot !== null ? ', ' + env.bot : ''})">
                    ⬇ <span class="ml-2">PREVIOUS UPDATES</span>
                  </div>`
        }
      }
      html += `</div>
              <div
                class="btn primary mt-4 mb-2${status === -1 ? ' btn-disabled' : ''}"
                onclick="updateEnv(this, '${env.name}'${env.bot  !== undefined ? ', ' + env.bot : ''})">
                UPDATE
              </div>
            </div>`
    }
    html += '</div>'
    return { html, isRunning }
}

const actionsBtns = (actions) => {
  let html = ''
  for (let index = 0; index < actions.length; index++) {
    const action = actions[index];
    const hasLogs = !!action.logs && action.logs.length > 0
    const status = hasLogs ? action.logs[0].status : -2
    const needsParam = action.multiple && action.required
    html += `<div class="btn primary flex mr-2 mb-2${status === -1 || needsParam ? ' btn-disabled' : ''}"
              ${needsParam ? 'title="Choose what to run in the DETAIL view"' : ''}${action.confirm ? ` data-confirm data-name="${action.name}" data-server="${action.steps ? '' : (action.group || '')}"` : ''}
              onclick="triggerAction(this, '${action.key}'${action.bot  !== undefined ? ', ' + action.bot : ''})">
              ${status === -1 ? '<div class="icon icon-progress">⌛</div>' : ''}
              ${action.name.toUpperCase()}
            </div>`
  }
  return html
}

const actionsGrid = (actions, showHeader = true) => {
  let html = `<div class="grid">`
  if (showHeader) {
    html += `<div class="grid-header">
                  <div class="grid-col col-2 justify-center">NAME</div>
                  <div class="grid-col col-3 justify-center">LAST RUN</div>
                  <div class="grid-col col-2 justify-center">
                    SCHEDULE
                    <div class="btn secondary icon-sm ml-2"
                      onclick="openTab('https://github.com/node-cron/node-cron#allowed-fields')" >
                      ℹ</div>
                  </div>
                  <div class="grid-col justify-center">ACTIONS</div>
                </div>`
  }
  for (let index = 0; index < actions.length; index++) {
    const action = actions[index];
    const hasLogs = !!action.logs && action.logs.length > 0
    const status = hasLogs ? action.logs[0].status : -2
    const statusTxt = getStatusTxt(status)
    const statusInt = parseInt(status)
    const lastRun = hasLogs ? parseInt(action.logs[0].date) : null
    html += `<div class="grid-row">
              <div class="grid-col col-2 justify-center">${action.name}</div>
              <div class="grid-col col-3 justify-center">
                ${!!lastRun ?
                  `<div class="icon icon-${statusTxt}">${statusInt == 0 ? '✔' : statusInt === 3 ? '⚠️' : statusInt > 0 ? '✖' : statusInt == -1 ? '⌛' : ''}</div>
                  <span class="date ml-2">${lastRun}</span>` : ''}
              </div>
              <div class="grid-col col-2 justify-center">
                ${!!action.cron ? `<div class="badge">⏱ ${action.isPaused ? 'PAUSED' : 'ON'}</div><span class="ml-2">${action.cron}</span>` : ''}
              </div>
              <div class="grid-col justify-center">
                <div class="flex flex-max justify-spaceEvenly align-center">
                  ${!!action.cron ?
                  `<div class="btn condensed secondary ${action.isPaused ? 'btn-pressed' : 'my-1'}" 
                    onclick="toggleAction(this, '${action.key}'${action.bot  !== undefined ? ', ' + action.bot : ''})">
                    &#10074;&#10074;<span class="ml-2">⏱</span>
                  </div>` : ''
                  }
                  <div class="btn condensed secondary my-1${!!hasLogs ? '' : ' btn-disabled'}" 
                    onclick="listLogs('action', '${action.key}', '${action.name}'${action.bot  !== undefined && action.bot !== null  ? ', ' + action.bot : ''})">
                    📋<span class="ml-2">LOGS</span>
                  </div>
                  ${paramsHtml(action)}
                  <div class="btn condensed primary my-1${runBtnClass(action, status)}"${runBtnData(action, status)}
                    onclick="triggerAction(this, '${action.key}'${action.bot  !== undefined ? ', ' + action.bot : ''})">
                    ▶<span class="ml-2">RUN</span>
                  </div>
                </div>
              </div>
            </div>`
  }
  html += '</div>'
  return html
}

const actionsCatalog = (actions) => {
  let html = '<div class="catalog">'
  for (let index = 0; index < actions.length; index++) {
    const action = actions[index];
    const hasLogs = !!action.logs && action.logs.length > 0
    const status = hasLogs ? action.logs[0].status : -2
    const statusTxt = getStatusTxt(status)
    const lastRun = hasLogs ? parseInt(action.logs[0].date) : null
    html += `<div class="catalog-row">
              <div class="catalog-header">NAME</div>
              <div class="catalog-col">${action.name}</div>
            </div>
            <div class="catalog-row">
              <div class="catalog-header">LAST RUN</div>
              <div class="catalog-col">
                ${!!lastRun ?
                  `<div class="icon icon-${statusTxt}">${status == 0 ? '✔' : status > 0 ? '✖' : status == -1 ? '⌛' : ''}</div>
                  <span class="date ml-2">${lastRun}</span>` : ''}
              </div>
            </div>
            <div class="catalog-row">
              <div class="catalog-header">
                SCHEDULE
                <div class="btn secondary icon-sm ml-2"
                  onclick="openTab('https://github.com/node-cron/node-cron#allowed-fields')" >
                  ℹ</div>
              </div>
              <div class="catalog-col">
                ${!!action.cron ? `<div class="badge">⏱ ${action.isPaused ? 'PAUSED' : 'ON'}</div><span class="ml-2">${action.cron}</span>` : ''}
              </div>
            </div>
            <div class="catalog-row">
              <div class="catalog-header">ACTIONS</div>
              <div class="catalog-col">
                <div class="flex flex-max justify-spaceEvenly align-center">
                  ${!!action.cron ?
                  `<div class="btn condensed secondary ${action.isPaused ? 'btn-pressed' : 'my-1'}" 
                    onclick="toggleAction(this, '${action.key}'${action.bot  !== undefined ? ', ' + action.bot : ''})">
                    &#10074;&#10074;<span class="ml-2">⏱</span>
                  </div>` : ''
                  }
                  <div class="btn condensed secondary my-1${!!hasLogs ? '' : ' btn-disabled'}" 
                    onclick="listLogs('action', '${action.key}', '${action.name}'${action.bot  !== undefined && action.bot !== null  ? ', ' + action.bot : ''})">
                    📋<span class="ml-2">LOGS</span>
                  </div>
                  ${paramsHtml(action)}
                  <div class="btn condensed primary my-1${runBtnClass(action, status)}"${runBtnData(action, status)}
                    onclick="triggerAction(this, '${action.key}'${action.bot  !== undefined ? ', ' + action.bot : ''})">
                    ▶<span class="ml-2">RUN</span>
                  </div>
                </div>
              </div>
            </div>
            <div class="catalog-separator"></div>`
  }
  html += '</div>'
  return html
}

// One box per server (VM); inside it, actions with a "group" in their config are shown under that subtitle
const actionGroupHtml = (group, actions, renderFn, cls) => {
  let html = `<div class="flex flex-column container-embed mb-2 mr-2 ${cls || ''}">`
  if (group !== 'undefined') {
    const host = actions[0] && actions[0].host
    html += `<h4 class="text-header ma-0">${group}${host ? `<span class="server-ip">${host}</span>` : ''}</h4>`
  }
  const bySubgroup = actions.groupBy('subgroup').undefinedFirst()
  let first = true
  for (const subgroup in bySubgroup) {
    if (subgroup !== 'undefined') {
      html += `<h5 class="text-subheader">${subgroup}</h5>`
    }
    html += `<div class="flex flex-wrap ${subgroup !== 'undefined' ? 'mt-1' : 'mt-4'}">${renderFn(bySubgroup[subgroup], first)}</div>`
    first = false
  }
  html += '</div>'
  return html
}

// "simpleView: false" in the config hides the SIMPLE tab (only DETAIL)
const actionsHtml = async () => {
  const actions = await actionManager.getActions()
  const actionsByGroup = actions.groupBy('group').undefinedFirst()
  const simpleView = config.simpleView !== false
  const isRunning = actions.some(action => !!action.logs && action.logs.length > 0 && action.logs[0].status == -1)
  let html = ''
  if (simpleView) {
    html += `<div class="tabs">
                <div class="tab" onclick="actionTab('actionButtons')">SIMPLE</div>
                <div class="tab selected" onclick="actionTab('actionGrid')">DETAIL</div>
              </div>
              <div id="actionButtons" class= "flex flex-wrap hidden">`
    for (const group in actionsByGroup) {
      html += actionGroupHtml(group, actionsByGroup[group], actionsBtns)
    }
    html += '</div>'
  }
  html += '<div id="actionGrid" class= "flex flex-wrap">'
  for (const group in actionsByGroup) {
    const groupActions = actionsByGroup[group];
    html += actionGroupHtml(group, groupActions, actionsGrid, 'grid-container')
    html += actionGroupHtml(group, groupActions, actionsCatalog, 'catalog-container')
  }
  html += '</div>'
  return { html, isRunning }
}

const dialog = () => {
  html = `<div id="dialog" class="cover" onclick="closeDialog(event)">
            <div class="modal">
              <div class="modal-bar">
                <div id="dialog-title" class="modal-title">Title</div>
                <div class="modal-close btn inline" onclick="closeDialog(event)">✖</div>
              </div>
              <div id="dialog-content" class="modal-content">Content</div>
            </div>
          </div>`
  return html
}

module.exports = {
  draw: async () => {
    let isRunning = false
    let html = `<div class="flex flex-column">
                  <h4 class="text-header">ENVIRONMENTS</h4>`
    const envsHtml = await environmentsHtml()
    html += envsHtml.html + '</div>'
    isRunning = envsHtml.isRunning
    html += `<div class="flex flex-column">
              <h4 class="text-header mb-2">ACTIONS</h4>`
    const actsHtml = await actionsHtml()
    html += actsHtml.html + '</div>' + dialog()
    isRunning = isRunning || actsHtml.isRunning
    // Signature of the latest logs: the page polls /state and reloads when it changes (public/script.js)
    html += `<div id="board-state" class="hidden" data-state="${escapeAttr(await boardState())}"${isRunning ? ' data-running' : ''}></div>`
    return html
  }
}