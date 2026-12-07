const request = (url, method, data, file = false) => {
  let opts = {
    redirect: 'follow',
    headers: {
      token: localStorage['token']
    }
  }
  if (method) {
    opts.method = method
  }
  if (data) {
    if (file) {
      opts.body = data
    } else {
      opts.headers['Content-Type'] = 'application/json'
      opts.body = JSON.stringify(data)
    }
  }
  return fetch(url, opts)
  .then(async response => {
    if (response.redirected) {
      window.location.href = response.url
    } else {
      const view = response.headers.get('view')
      if (view) {
        document.querySelector('main').innerHTML = await response.text()
        if (view === 'login') {
          toggleMenuActions(false)
          loginScript()
        } else {
          toggleMenuActions(true)
        }
        parseDates()
        loadOperations()
        restoreActionTab()
        watchState()
      } else {
        return response.text()
      }
    }
  })
  .catch((error) => {
    console.error('Error:', error);
  });
}

const toggleMenuActions = (show) => {
  const menuActions = document.querySelectorAll('.top-menu .btn, .top-menu .v-separator');
  for (let index = 0; index < menuActions.length; index++) {
    const action = menuActions[index];
    if (show) {
      action.classList.remove('hidden')
    } else {
      action.classList.add('hidden')
    }
  }
}

const parseDates = () => {
  const dates = document.getElementsByClassName('date')
  for (let index = 0; index < dates.length; index++) {
    const date = dates[index];
    if (!date.classList.contains('parsed')) {
      date.innerHTML = new Date(parseInt(date.innerHTML)).toLocaleString(undefined, {
        weekday: 'short',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric'
      })
      date.classList.add('parsed')
    }
  }
}

const loadOperations = () => {
  const tabs = document.getElementsByClassName('tab')
  for (let index = 0; index < tabs.length; index++) {
    const tab = tabs[index];
    tab.addEventListener('click', () => {
      if (!tab.classList.contains('selected')) {
        const siblings = tab.closest('.tabs').querySelectorAll('.tab')
        for (let index = 0; index < siblings.length; index++) {
          const sibling = siblings[index];
          sibling.classList.remove('selected')
        }
        tab.classList.add('selected')
      }
    })
  }
}

const getStatusTxt = (status) => {
  if (isNaN(status)) {
    return 'progress'
  }
  const statInt = parseInt(status)
  switch (statInt) {
    case 0: return 'success'
    case 3: return 'warn'
    case -2: return 'new'
    case -1: return 'progress'
    default: return 'error'
  }
}

const loginScript = () => {
  if (document.forms['loginForm']) {
    document.getElementById('passError').style.display = 'none';
    document.forms['loginForm'].addEventListener('submit', (event) => {
      event.preventDefault();
      fetch(event.target.action, {
        method: 'POST',
        body: new URLSearchParams(new FormData(event.target)) // event.target is the form
      }).then((resp) => {
        return resp.text()
      }).then((token) => {
        if (token === 'Forbidden') {
          document.getElementById('passError').style.display = 'initial'
        } else {
          document.getElementById('passError').style.display = 'none'
          localStorage['token'] = token
          request('/router')
        }
      }).catch((error) => {
        console.error('Error:', error)
      });
    });
  }
}

const logout = () => {
  localStorage.removeItem('token')
  location.reload()
}

const updateEnv = async (btnEl, env, bot) => {
  const itemEl = btnEl.closest('.list-item')
  if (!btnEl.classList.contains('btn-disabled')) {
    itemEl.classList.remove('bg-success', 'bg-error', 'bg-new')
    itemEl.classList.add('bg-progress')
    btnEl.classList.add('btn-disabled')
    const versionEl = document.getElementById(`${env.toLowerCase()}Version`)
    let version = {}
    if (versionEl) {
      const properties = [...versionEl.querySelectorAll('input')]
      for (let index = 0; index < properties.length; index++) {
        const propEl = properties[index]
        const name = propEl.getAttribute('name')
        // Send the real version behind the displayed one (e.g. "1.2" shown as "1.2.0"), unless the user typed another
        const real = propEl.dataset.real
        version[name] = real && displayVersion(real) === propEl.value ? real : propEl.value
      }
    }
    const params = bot !== undefined ? {env, bot, version} : {env, version}
    request('/update','post', params).finally(() => {
       location.reload()
    })
  }
}

// Display only: "1.2" is shown as "1.2.0" (same rule as board.js)
const displayVersion = (version) => /^\d+\.\d+$/.test(version) ? `${version}.0` : version

const openVersionSelect = (selectEl) => {
  const inputEl = selectEl.parentElement.querySelector(`input[name="${selectEl.name}"]`)
  const real = inputEl.dataset.real && displayVersion(inputEl.dataset.real) === inputEl.value ? inputEl.dataset.real : inputEl.value
  const selectedOption = selectEl.parentElement.querySelector(`option[value="${real}"]`)
  if (! selectedOption) {
    const fakeOption = document.getElementById('fakeOption')
    fakeOption.innerHTML = inputEl.value
    fakeOption.classList.remove('hidden')
    fakeOption.selected = true
  } else {
    selectedOption.selected = true
  }
}

const selectVersion = (selectEl) => {
  const fakeOption = document.getElementById('fakeOption')
  if (selectEl !== fakeOption) {
    const version = selectEl.value
    const inputEl = selectEl.parentElement.querySelector(`input[name="${selectEl.name}"]`)
    inputEl.value = displayVersion(version)
    inputEl.dataset.real = version
  }
  fakeOption.innerHTML = ''
  fakeOption.classList.add('hidden')
}

const blurVersionSelect = () => {
  const fakeOption = document.getElementById('fakeOption')
  fakeOption.innerHTML = ''
  fakeOption.classList.add('hidden')
}

const showLog = async (type, key, name, log, status, bot) => {
  let path = `/log?${type}=${key}&date=${log}`
  if (bot !== undefined) {
    path += `&bot=${bot}`
  }
  const logTxt = await request(path, 'get')
  const statusTxt = getStatusTxt(status)
  document.querySelector('main').innerHTML = `
    <div class="subtitle header flex align-center header-${statusTxt}">
      <div class="icon icon-${statusTxt}">${status == 0 ? '✔' : status === 3 ? '⚠️' : status > 0 ? '✖' : '⌛'}</div>
      <span class="mx-1 date">${log}</span>${type === 'env' ? ' on' : ' by'} "${name.toUpperCase()}"</div>
    <pre><code>${logTxt}</code></pre>`
  parseDates()
}

const listLogs = async (type, key, name, bot) => {
  let path = `/logs?${type}=${key}`
  if (bot !== undefined) {
    path += `&bot=${bot}`
  }
  const resp = await request(path, 'get')
  const logs = JSON.parse(resp).sort().reverse()
  if (logs.length > 0) {
    let html = `
      <div class="flex flex-column">`
      for (let index = 0; index <Math.min(logs.length, 200); index++) {
        const log = logs[index]
        const logArray = log.split('-')
        const date = logArray[0]
        const logStatus = getStatusTxt(logArray[1])
        const statusInt = parseInt(logArray[1])
        html += `<div 
                  class="sublist-item btn flex justify-spaceAround mx-4 my-2 item-${logStatus} ${index === 0 ? ' mb-8' : ''}"
                  onclick="showLog('${type}', '${key}', '${name}', ${date}, ${logArray[1]}${bot  !== undefined ? ', ' + bot : ''})">
                  <div class="icon icon-${logStatus}">${statusInt === 0 ? '✔' : statusInt === 3 ? '⚠️' : statusInt > 0 ? '✖' : '⌛'}</div>
                  <span class="date">${date}</span></div>`
      }
    html += '</div>'
    document.getElementById('dialog-content').innerHTML = html
    document.getElementById('dialog-title').innerHTML = `"${name.toUpperCase()}" ${type === 'env' ? 'Updates' : 'Logs'}`
    const dialogEl = document.getElementById('dialog')
    dialogEl.style.display = 'flex'
    parseDates()
  }
}

// Checkbox params: the summary shows "All"/"Select" or how many are checked;
// with "required" the RUN button is enabled only when something is checked
const updateParamsSummary = (checkboxEl) => {
  const multipleEl = checkboxEl.closest('.params-multiple')
  const count = multipleEl.querySelectorAll('input[type="checkbox"]:checked').length
  const required = multipleEl.hasAttribute('data-required')
  multipleEl.querySelector('summary').textContent = count > 0 ? `${count} selected` : required ? 'Select' : 'All'
  const runEl = Array.from(multipleEl.parentNode.children).find(node => node.hasAttribute && node.hasAttribute('data-needs-param'))
  if (runEl && !runEl.hasAttribute('data-running')) {
    runEl.classList.toggle('btn-disabled', count === 0)
  }
}
// Params chosen next to the RUN button (select or checkbox list)
const actionParams = (btnEl, actionKey, bot) => {
  let params = bot !== null && bot !== undefined ? {key: actionKey, bot} : {key: actionKey}
  const selectEl = Array.from(btnEl.parentNode.children).find(node => node.tagName === 'SELECT')
  const multipleEl = Array.from(btnEl.parentNode.children).find(node => node.classList && node.classList.contains('params-multiple'))
  if (selectEl && selectEl.value) {
    params.param = selectEl.value
  } else if (multipleEl) {
    // Checked values, comma separated; nothing checked = no param (the script runs over all)
    const checked = Array.from(multipleEl.querySelectorAll('input[type="checkbox"]:checked')).map(el => el.value)
    if (checked.length > 0) {
      params.param = checked.join(',')
    }
  }
  return params
}

const escapeHtml = (txt) => String(txt).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// "confirm: true" actions: shows what the action would do (its preview.sh) and waits for Confirm/Cancel
const confirmAction = (name, server, params) => new Promise(async (resolve) => {
  const titleEl = document.getElementById('dialog-title')
  const contentEl = document.getElementById('dialog-content')
  const dialogEl = document.getElementById('dialog')
  const paramTxt = params.param ? ` (${escapeHtml(params.param)})` : ''
  titleEl.innerHTML = `Run "${escapeHtml(name)}"${paramTxt}${server ? ` on ${escapeHtml(server)}` : ''}?`
  contentEl.innerHTML = '<div class="pa-4">⌛ Checking what it will do...</div>'
  dialogEl.style.display = 'flex'
  dialogEl.onConfirmClose = () => resolve(false)   // closing the dialog = cancel
  let preview = { code: 0, output: '' }
  try {
    preview = JSON.parse(await request('/preview', 'post', params))
  } catch (err) {
    preview = { code: 1, output: 'Could not get the preview.' }
  }
  const ok = preview.code === 0
  contentEl.innerHTML = `
    ${preview.output ? `<pre class="preview-output${ok ? '' : ' preview-error'}">${escapeHtml(preview.output.trim())}</pre>` : ''}
    ${ok ? '' : '<div class="pa-2">The preview failed: the action was not run.</div>'}
    <div class="flex justify-spaceEvenly mt-4 mb-2">
      <div class="btn secondary" id="confirm-cancel">CANCEL</div>
      ${ok ? '<div class="btn primary" id="confirm-ok">▶ CONFIRM</div>' : ''}
    </div>`
  const close = (result) => {
    dialogEl.onConfirmClose = null
    dialogEl.style.display = 'none'
    resolve(result)
  }
  document.getElementById('confirm-cancel').onclick = () => close(false)
  if (ok) {
    document.getElementById('confirm-ok').onclick = () => close(true)
  }
})

const triggerAction = async (btnEl, actionKey, bot) => {
  if (btnEl.classList.contains('btn-disabled')) {
    return
  }
  const params = actionParams(btnEl, actionKey, bot)
  if (btnEl.hasAttribute('data-confirm')) {
    const confirmed = await confirmAction(btnEl.getAttribute('data-name'), btnEl.getAttribute('data-server'), params)
    if (!confirmed) {
      return
    }
  }
  btnEl.classList.add('btn-disabled')
  btnEl.setAttribute('data-running', '')
  btnEl.innerHTML = '<div class="icon icon-progress">⌛</div>' + btnEl.innerHTML
  resetControls(btnEl.parentNode)
  request('/action','post', params).then(() => {
    watchState(true)   // the board reloads as soon as the action starts, and again when it ends
  })
}

const toggleAction = async (el, actionKey, bot) => {
  const params = bot !== null ? {key: actionKey, bot} : {key: actionKey}
  request('/toggle','post', params).then(() => {
    const ancestorEl = el.closest('.grid-col') || el.closest('.catalog-row')
    const badge = ancestorEl.previousElementSibling.querySelector('.badge')
    if (el.classList.contains('btn-pressed')) {
      el.classList.remove('btn-pressed')
      badge.innerHTML = '⏱ ON'
    } else {
      el.classList.add('btn-pressed')
      badge.innerHTML = '⏱ PAUSED'
    }
  })
}

const closeDialog = (ev) => {
  ev.preventDefault();
  if (ev.target.id === 'dialog' || ev.target.classList.contains('modal-close')) {
    const dialogEl = document.getElementById('dialog')
    dialogEl.style.display = 'none'
    if (dialogEl.onConfirmClose) {
      dialogEl.onConfirmClose()
      dialogEl.onConfirmClose = null
    }
  }
}

const actionTab = (id) => {
  sessionStorage['actionTab'] = id
  const others = id === 'actionGrid' ? ['actionButtons'] : ['actionGrid']
  for (let index = 0; index < others.length; index++) {
    const otherTabId = others[index];
    const otherTab = document.getElementById(otherTabId)
    if (!otherTab.classList.contains('hidden')) {
      otherTab.classList.add('hidden')
      break
    }
  }
  document.getElementById(id).classList.remove('hidden')
}

const openTab = (url) => {
  window.open(url, "_blank")
}

const sendSmoke = () => {
  const fileInput = document.querySelector('input[type="file"]')
  console.log(fileInput.files[0])
  request('/smoke', 'POST', fileInput.files[0], true).then(() => {
    document.getElementById('dialog-content').innerHTML = "The smoke test results file was accepted.<br>You'll receive a smoke test notification email if necessary."
    document.getElementById('dialog-title').innerHTML = 'File accepted'
    const dialogEl = document.getElementById('dialog')
    dialogEl.style.display = 'flex'
  }).catch(() => {
    document.getElementById('dialog-content').innerHTML = "Please contact the admin."
    document.getElementById('dialog-title').innerHTML = 'File not accepted'
    const dialogEl = document.getElementById('dialog')
    dialogEl.style.display = 'flex'
  })
}
// Close an open params dropdown when clicking outside of it
document.addEventListener('click', (event) => {
  document.querySelectorAll('details.params-multiple[open]').forEach(el => {
    if (!el.contains(event.target)) {
      el.removeAttribute('open')
    }
  })
})

// SIMPLE/DETAIL tab chosen, kept when the board is redrawn
const restoreActionTab = () => {
  if (sessionStorage['actionTab'] === 'actionButtons' && document.getElementById('actionButtons')) {
    actionTab('actionButtons')
  }
}

// Auto refresh: the board polls /state (latest log of every env and action, here and in the bots) and redraws
// itself when it changes, i.e. when something starts or ends (also schedules or someone else's runs).
// Every 5 s while something is running or was just triggered, every 30 s otherwise.
// It waits while the user is choosing something (open dialog or list, a changed param or version).
let stateTimer = null

const userIsBusy = () => {
  const dialogEl = document.getElementById('dialog')
  if (dialogEl && dialogEl.style.display === 'flex') {
    return true
  }
  if (document.querySelector('details.params-multiple[open]')) {
    return true
  }
  const main = document.querySelector('main')
  const changed = Array.from(main.querySelectorAll('input, select')).some(el => {
    if (el.tagName === 'SELECT') {
      const defaultIndex = Array.from(el.options).findIndex(option => option.defaultSelected)
      return el.selectedIndex !== (defaultIndex === -1 ? 0 : defaultIndex)
    }
    if (el.type === 'checkbox') {
      return el.checked !== el.defaultChecked
    }
    return el.value !== el.defaultValue
  })
  return changed || ['SELECT', 'INPUT'].includes(document.activeElement && document.activeElement.tagName)
}

// Back to the defaults (after triggering, so the controls don't hold the refresh)
const resetControls = (containerEl) => {
  containerEl.querySelectorAll('input[type="checkbox"]').forEach(el => { el.checked = el.defaultChecked })
  containerEl.querySelectorAll('select').forEach(el => {
    const defaultIndex = Array.from(el.options).findIndex(option => option.defaultSelected)
    el.selectedIndex = defaultIndex === -1 ? 0 : defaultIndex
  })
  const multipleEl = containerEl.querySelector('.params-multiple')
  if (multipleEl) {
    multipleEl.querySelector('summary').textContent = multipleEl.hasAttribute('data-required') ? 'Select' : 'All'
  }
}

const watchState = (fast = false) => {
  clearTimeout(stateTimer)
  const stateEl = document.getElementById('board-state')
  if (!stateEl) {
    return
  }
  const every = fast || stateEl.hasAttribute('data-running') ? 5000 : 30000
  stateTimer = setTimeout(async () => {
    const currentEl = document.getElementById('board-state')
    if (!currentEl) {
      return
    }
    try {
      const resp = JSON.parse(await request('/state'))
      if (resp.state !== currentEl.getAttribute('data-state')) {
        if (userIsBusy()) {
          return watchState(true)   // try again in a moment
        }
        return request('/router')  // redraws the board (and starts watching again)
      }
    } catch (err) {
      // the server may be restarting: keep watching
    }
    watchState(fast)
  }, every)
}
