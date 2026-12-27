#!/usr/bin/env node
// Starts the Pitcher helper and opens it in the browser.
import { spawn } from 'node:child_process'
import { PORT, startServer } from '../server/index.mjs'

const url = `http://localhost:${PORT}`

function open(target) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', target] : [target]
  spawn(cmd, args, { stdio: 'ignore', detached: true }).unref()
}

try {
  await startServer()
} catch (err) {
  if (err.code === 'EADDRINUSE') {
    console.log(`The Pitcher helper is already running at ${url}`)
    if (!process.argv.includes('--no-open')) open(url)
    process.exit(0)
  }
  throw err
}

console.log(`\n  Pitcher helper is running at ${url}`)
console.log('  It runs Claude Code on this computer with your own Claude, Chrome and Figma.')
console.log('  Keep this window open while you use it. Press Ctrl+C to stop.\n')
if (!process.argv.includes('--no-open')) open(url)
