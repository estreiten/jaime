const os = require('os')
const dns = require('dns').promises
const net = require('net')

// IPs shown next to each server name on the board (and used for "{host}" in env links)
const cache = {}

// This machine: "host" in the config, or its first IPv4 that isn't loopback
const ownIp = () => {
  const config = require('./config')
  if (config.host) {
    return config.host
  }
  const interfaces = os.networkInterfaces()
  for (const name in interfaces) {
    const found = (interfaces[name] || []).find(addr => (addr.family === 'IPv4' || addr.family === 4) && !addr.internal)
    if (found) {
      return found.address
    }
  }
  return ''
}

// A bot: its configured host, resolved to an IP if it's a name
const resolveIp = async (host) => {
  if (!host || net.isIP(host)) {
    return host || ''
  }
  if (cache[host] === undefined) {
    try {
      cache[host] = (await dns.lookup(host, { family: 4 })).address
    } catch (err) {
      cache[host] = host
    }
  }
  return cache[host]
}

module.exports = { ownIp, resolveIp }
