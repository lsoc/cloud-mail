import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const remote = 'https://images.example.org'
const content = `<html><head>
  <link rel="stylesheet" href="${remote}/theme.css">
  <style>@import "${remote}/style.css";
    @font-face {font-family:remote;src:url(${remote}/font)}
    p {font-family:remote;background-image:url(${remote}/bg.png)}
  </style></head><body>
  <p>Private mail</p>
  <img src="${remote}/photo.jpg" onerror="alert(1)">
  <img src="//images.example.org/logo.png">
  <img src="/proxy?url=https%3A%2F%2Fimages.example.org%2Fcached&amp;emailId=999">
  <img srcset="${remote}/retina.png 1x">
  <img width="1" height="1" src="${remote}/pixel">
  <img alt="inline" src="data:image/png;base64,${pixel}">
  <img alt="attachment" src="{{domain}}attachments/0123456789abcdef0123456789abcdef.png">
  <video poster="${remote}/poster"><source src="${remote}/video"></video>
  <audio src="${remote}/sound"></audio>
  <div style="background-image:image-set('${remote}/other' 1x)">Hello</div>
  <iframe src="${remote}/frame"></iframe>
  <a href="${remote}/link">Website</a>
  </body></html>`

test('mail privacy from prefetch to consent and revocation', async t => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
  t.after(() => server.close())
  await server.listen()
  const base = server.resolvedUrls.local[0]
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport: { width: 375, height: 720 } })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const direct = [], proxy = [], errors = []
  page.on('pageerror', err => errors.push(err.message))
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (!url.href.startsWith(base)) {
      direct.push(url.href)
      return route.abort()
    }
    if (url.pathname === '/proxy') proxy.push(url.searchParams)
    else if (!url.pathname.startsWith('/attachments/')) return route.continue()
    return route.fulfill({ contentType: 'image/png', body: Buffer.from(pixel, 'base64') })
  })
  async function open(id, login = 'me@example.org') {
    await page.evaluate(([id, login]) => window.readMail(id, login), [id, login])
    await page.frameLocator('iframe').getByText('Private mail').waitFor()
    await page.waitForLoadState('networkidle')
  }
  async function prefetch() {
    await page.goto(base + 'tests/mail.html')
    await page.waitForFunction(() => window.prefetch !== undefined)
    await page.evaluate(content => {
      for (const emailId of [1, 2, 3]) {
        window.prefetch({ emailId, content, sendEmail: 'news@example.org',
          senderEmail: emailId === 3 ? 'other@example.org' : 'news@example.org' })
      }
      window.quote(1)
    }, content)
    await page.waitForLoadState('networkidle')
  }
  const button = name => page.getByRole('button', { name, exact: true })
  await prefetch()
  assert.equal(proxy.length, 0)
  await open(1)
  assert.deepEqual(errors, [])
  assert.deepEqual(direct, [])
  assert.equal(proxy.length, 0)
  const frame = page.frameLocator('iframe')
  for (const alt of ['inline', 'attachment']) {
    assert.equal(await frame.getByAltText(alt).evaluate(img => img.naturalWidth), 1)
  }
  await button('仅本次加载').click()
  await page.waitForFunction(() => document.querySelector('iframe').contentDocument?.images[0]?.naturalWidth > 0)
  await page.waitForLoadState('networkidle')
  assert.deepEqual(proxy.map(p => p.get('url')).sort(),
    ['bg.png', 'cached', 'logo.png', 'photo.jpg', 'retina.png'].map(path => remote + '/' + path))
  assert.ok(proxy.every(p => p.get('emailId') === '1'))
  proxy.length = 0
  await open(2)
  await button('仅本次加载').waitFor()
  assert.equal(proxy.length, 0)
  await button('始终信任此发件人').click()
  await page.getByRole('dialog').getByRole('button', { name: '始终信任此发件人' }).click()
  await button('撤销信任').waitFor()
  await prefetch()
  proxy.length = 0
  await open(1)
  await button('撤销信任').waitFor()
  assert.ok(proxy.length > 0)
  proxy.length = 0
  await open(3)
  await open(1, 'another@example.org')
  assert.equal(proxy.length, 0)
  await open(1)
  const secondTab = await context.newPage()
  await secondTab.goto(base + 'tests/mail.html')
  await secondTab.waitForFunction(() => window.prefetch !== undefined)
  await secondTab.evaluate(content => {
    window.prefetch({ emailId: 4, content, sendEmail: 'news@example.org', senderEmail: 'news@example.org' })
    window.readMail(4, 'me@example.org')
  }, content)
  await secondTab.getByText('撤销信任').waitFor()
  await secondTab.getByText('撤销信任').click()
  await secondTab.close()
  await button('仅本次加载').waitFor()
  await prefetch()
  proxy.length = 0
  await open(1)
  assert.equal(proxy.length, 0)
  assert.deepEqual(direct, [])
  assert.deepEqual(errors, [])
})
