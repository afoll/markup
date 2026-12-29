import test from 'node:test'
import assert from 'node:assert/strict'
import { webLink } from '../electron/main/webLink.ts'

test('confirm the same canonical HTTP(S) address that the browser will receive', () => {
  assert.equal(webLink('HTTP://EXAMPLE.org:80/abc?q=two words#3').href, 'http://example.org/abc?q=two%20words#3')
  assert.equal(webLink('https://bücher.example/').host, 'xn--bcher-kva.example')
  for (const invalid of [undefined, {}, null, 7, '//example.org', '/relative', 'file:///C:/test',
    'javascript:alert(1)', 'data:text/plain,hey', 'mailto:abc@example.org', 'ms-settings:display',
    'https://example.org@elsewhere.test', 'https://ex\nample.org', 'https://host\\other',
    'https://host:bad', 'https:///example.org', 'https://host/' + 'é'.repeat(400)]) {
    assert.equal(webLink(invalid), null)
  }
})
