import { setTimeout as delay } from 'node:timers/promises'

const port = process.env.SUDOKU_DESKTOP_DEBUG_PORT
if (!port) throw new Error('SUDOKU_DESKTOP_DEBUG_PORT is required')

const profileName = 'Connect Hub CI fixture'
const payload = {
  h: '127.0.0.1',
  p: 18443,
  k: '12'.repeat(32),
  n: profileName,
  a: 'ascii',
  e: 'aes-128-gcm',
  hd: true,
  hm: 'legacy',
  hx: 'off',
  x: true,
}
const link = 'sudoku://' + Buffer.from(JSON.stringify(payload)).toString('base64url')

async function waitFor(probe, description) {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    const result = await probe()
    if (result) return result
    await delay(250)
  }
  throw new Error('Timed out waiting for ' + description)
}

const target = await waitFor(async () => {
  const response = await fetch('http://127.0.0.1:' + port + '/json/list').catch(() => null)
  if (!response?.ok) return null
  return (await response.json()).find((page) => page.type === 'page' && page.webSocketDebuggerUrl)
}, 'the Sudoku Desktop WebView')

const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', reject, { once: true })
})

let callId = 0
async function evaluate(expression) {
  const id = ++callId
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.removeEventListener('message', onMessage)
      reject(new Error('WebView evaluation timed out'))
    }, 5000)

    function onMessage(event) {
      const message = JSON.parse(event.data)
      if (message.id !== id) return
      clearTimeout(timer)
      socket.removeEventListener('message', onMessage)
      if (message.error || message.result.exceptionDetails) {
        reject(new Error('WebView evaluation failed'))
        return
      }
      resolve(message.result.result.value)
    }

    socket.addEventListener('message', onMessage)
    socket.send(JSON.stringify({
      id,
      method: 'Runtime.evaluate',
      params: { expression, returnByValue: true },
    }))
  })
}

try {
  await waitFor(() => evaluate(`
    (() => {
      const nodes = [...document.querySelectorAll('.nav-btn')]
        .find((button) => ['Nodes', '节点', 'Узлы'].includes(button.title))
      if (!nodes) return false
      nodes.click()
      return true
    })()
  `), 'the Nodes navigation button')
  await evaluate(`
    (() => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', ${JSON.stringify(link)})
      window.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }))
    })()
  `)
  await waitFor(
    () => evaluate('document.body.innerText.includes(' + JSON.stringify(profileName) + ')'),
    'the imported Sudoku profile',
  )
  console.log('The Sudoku Desktop Nodes view displayed the imported profile')
} finally {
  socket.close()
}
