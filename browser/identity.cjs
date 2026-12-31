const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

// A single local secret gives each existing profile a stable, distinct seed.
// This file is deliberately outside the JSON account backup and session partitions.
function secretFor(dir) {
 const file = path.join(dir, 'identity-secret')
 try { return fs.readFileSync(file) }
 catch (e) { if (e.code !== 'ENOENT') throw e }
 const value = crypto.randomBytes(32)
 try { fs.writeFileSync(file, value, {flag:'wx', mode:0o600}); return value }
 catch (e) { if (e.code !== 'EEXIST') throw e; return fs.readFileSync(file) }
}

function profileSeed(secret, id) {
 return crypto.createHmac('sha256', secret).update(id).digest().readUInt32BE(0)
}

function chromeAgent(version) {
 const major = Number.parseInt(version, 10)
 if (!Number.isInteger(major) || major < 100) throw Error('Chromium version unavailable')
 // Chromium's actual major version is retained; a Firefox string would disagree
 // with the engine, feature set and Client Hints.
 return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`
}

module.exports = {secretFor, profileSeed, chromeAgent}
