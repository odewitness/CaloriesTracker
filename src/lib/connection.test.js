import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTrackedFetch, hasReadFailed, setReadFailed } from './connection'

const READ = 'https://exemple.test/rest/v1/journal?select=*'
const tracked = (base) => createTrackedFetch(base, { retryDelayMs: 0 })
const offline = () => Promise.reject(new TypeError('Failed to fetch'))

describe('createTrackedFetch', () => {
  beforeEach(() => setReadFailed(false))

  it('retente une lecture et ne signale rien si la reprise passe', async () => {
    const base = vi.fn().mockImplementationOnce(offline).mockResolvedValueOnce({ status: 200 })
    expect(await tracked(base)(READ)).toEqual({ status: 200 })
    expect(base).toHaveBeenCalledTimes(2)
    expect(hasReadFailed()).toBe(false)
  })
  it('signale une lecture qui échoue deux fois', async () => {
    await expect(tracked(vi.fn(offline))(READ)).rejects.toThrow('Failed to fetch')
    expect(hasReadFailed()).toBe(true)
  })
  it('signale une erreur du serveur mais pas une erreur de requête', async () => {
    await tracked(vi.fn().mockResolvedValue({ status: 404 }))(READ)
    expect(hasReadFailed()).toBe(false)
    await tracked(vi.fn().mockResolvedValue({ status: 503 }))(READ)
    expect(hasReadFailed()).toBe(true)
  })
  it('ne rejoue jamais une écriture', async () => {
    const base = vi.fn(offline)
    await expect(tracked(base)(READ, { method: 'POST' })).rejects.toThrow()
    expect(base).toHaveBeenCalledTimes(1)
    expect(hasReadFailed()).toBe(false)
  })
})
