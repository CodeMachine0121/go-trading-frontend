import { ConnectorReturnAddressRejectedError } from '~/domain/errors/connector-return-address-rejected-error'

const LOOPBACK_PROTOCOL = 'http:'

const LOOPBACK_HOSTNAMES: readonly string[] = ['localhost', '127.0.0.1', '[::1]']

// Must stay in step with the back end's CONNECTOR_TRUSTED_REDIRECT_URIS default.
const TRUSTED_HOSTED_RETURN_ADDRESSES: readonly string[] = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
]

const TRUSTED_HOSTED_RETURN_PREFIXES: readonly string[] = [
  'https://oauth-redirect.googleusercontent.com/r/',
  'https://oauth-redirect.googleusercontent.com/a/',
  'https://oauth-redirect-sandbox.googleusercontent.com/r/',
  'https://oauth-redirect-sandbox.googleusercontent.com/a/',
  'https://oauth-redirect-test.googleusercontent.com/r/',
  'https://oauth-redirect-test.googleusercontent.com/a/',
]

export class ConnectorReturnAddressVo {
  readonly address: string

  // A local connector listens on this machine and a hosted one only at its trusted callback, so anything else is a redirect we must not follow.
  constructor(candidateAddress: string | undefined) {
    if (candidateAddress === undefined || !URL.canParse(candidateAddress)) {
      throw new ConnectorReturnAddressRejectedError()
    }

    const parsedAddress = new URL(candidateAddress)
    const loopback = parsedAddress.protocol === LOOPBACK_PROTOCOL
      && LOOPBACK_HOSTNAMES.includes(parsedAddress.hostname)
    const hostedCandidate = parsedAddress.protocol === 'https:'
      && parsedAddress.username === ''
      && parsedAddress.password === ''
      && parsedAddress.hash === ''
    const trustedHosted = hostedCandidate && (
      TRUSTED_HOSTED_RETURN_ADDRESSES.includes(parsedAddress.origin + parsedAddress.pathname)
      || this.matchesTrustedPrefix(candidateAddress, parsedAddress)
    )
    if (!loopback && !trustedHosted) {
      throw new ConnectorReturnAddressRejectedError()
    }

    this.address = parsedAddress.href
  }

  private matchesTrustedPrefix(rawAddress: string, parsedAddress: URL): boolean {
    const rawPath = this.rawPathOf(rawAddress)
    if (rawPath !== parsedAddress.pathname) {
      return false
    }

    const originAndPath = parsedAddress.origin + rawPath
    const matchedPrefix = TRUSTED_HOSTED_RETURN_PREFIXES.find(prefix => originAndPath.startsWith(prefix))
    if (matchedPrefix === undefined) {
      return false
    }

    const suffix = originAndPath.slice(matchedPrefix.length)
    const lowered = suffix.toLowerCase()
    if (suffix === '' || lowered.includes('%2f') || lowered.includes('%5c') || lowered.includes('%2e')) {
      return false
    }

    return suffix.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..')
  }

  private rawPathOf(rawAddress: string): string {
    const schemeSeparatorIndex = rawAddress.indexOf('://')
    if (schemeSeparatorIndex < 0) {
      return ''
    }

    const afterAuthority = rawAddress.slice(schemeSeparatorIndex + 3)
    const pathStartIndex = afterAuthority.indexOf('/')
    if (pathStartIndex < 0) {
      return ''
    }

    const pathAndRemainder = afterAuthority.slice(pathStartIndex)
    const queryIndex = pathAndRemainder.indexOf('?')
    const hashIndex = pathAndRemainder.indexOf('#')
    const endIndex = [queryIndex, hashIndex]
      .filter(index => index >= 0)
      .reduce((min, index) => Math.min(min, index), pathAndRemainder.length)

    return pathAndRemainder.slice(0, endIndex)
  }
}
