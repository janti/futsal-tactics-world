import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONTENT_SECURITY_POLICY } from '../../electron/csp'
import { isSafeDocumentName, resolveInside } from '../../electron/security/pathValidation'
import { isTrustedUrl, validateSender } from '../../electron/security/validateSender'

const root = path.resolve('some', 'userData')

describe('desktop path validation', () => {
  it('resolves plain relative paths inside the root', () => {
    expect(resolveInside(root, 'settings.json')).toBe(path.join(root, 'settings.json'))
    expect(resolveInside(root, '/assets/index.js')).toBe(path.join(root, 'assets', 'index.js'))
    expect(resolveInside(root, 'saves/a.json')).toBe(path.join(root, 'saves', 'a.json'))
    // A UNC-looking path is taken as relative: it stays inside.
    expect(resolveInside(root, '//server/share')).toBe(path.join(root, 'server', 'share'))
  })

  it('refuses anything that leaves the root', () => {
    for (const bad of ['../x', '..\\x', 'a/../../x', '/../x', '', '.', 'a\0b', 'C:\\Windows\\win.ini'])
      expect(resolveInside(root, bad), bad).toBeNull()
    expect(resolveInside(root, 42 as unknown as string)).toBeNull()
  })

  it('document names are short plain words', () => {
    expect(isSafeDocumentName('settings')).toBe(true)
    expect(isSafeDocumentName('tactic_slots-1')).toBe(true)
    for (const bad of ['', '../x', 'a.json', 'a b', 'x'.repeat(65), null, 3])
      expect(isSafeDocumentName(bad)).toBe(false)
  })
})

describe('desktop sender and navigation checks', () => {
  it('trusts only app://game and, in development, the dev server origin', () => {
    expect(isTrustedUrl('app://game/index.html')).toBe(true)
    expect(isTrustedUrl('app://other/index.html')).toBe(false)
    expect(isTrustedUrl('file:///C:/index.html')).toBe(false)
    expect(isTrustedUrl('https://example.com/')).toBe(false)
    expect(isTrustedUrl('http://localhost:5180/')).toBe(false)
    expect(isTrustedUrl('http://localhost:5180/x', 'http://localhost:5180/')).toBe(true)
    expect(isTrustedUrl('http://localhost:5181/x', 'http://localhost:5180/')).toBe(false)
    expect(isTrustedUrl('not a url')).toBe(false)
    expect(isTrustedUrl(undefined)).toBe(false)
  })

  it('IPC only from our own top-level frame', () => {
    expect(validateSender({ url: 'app://game/index.html', parent: null })).toBe(true)
    expect(validateSender({ url: 'app://game/index.html', parent: {} })).toBe(false)
    expect(validateSender({ url: 'https://evil.example/', parent: null })).toBe(false)
    expect(validateSender(null)).toBe(false)
  })

  it('the CSP allows only local code', () => {
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'self'")
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'self';")
    expect(CONTENT_SECURITY_POLICY).not.toContain('unsafe-eval')
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'")
  })
})
